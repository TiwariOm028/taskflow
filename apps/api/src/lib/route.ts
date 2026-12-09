import type { Request, RequestHandler, Response, Router } from 'express';
import { z, type ZodTypeAny } from 'zod';
import { badRequest } from './errors.js';
import { requireAuth } from '../middleware/auth.js';

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

export interface RouteRecord {
  method: Method;
  path: string;
  summary: string;
  tag: string;
  auth: boolean;
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params: string[];
  status: number;
  multipart?: boolean;
}

/** Every route registers here; OpenAPI is generated from this list (see openapi.ts). */
export const registry: RouteRecord[] = [];

export class Paged<T> {
  constructor(
    public data: T[],
    public nextCursor: string | null,
  ) {}
}
export const paged = <T>(data: T[], nextCursor: string | null) => new Paged(data, nextCursor);

interface Ctx<B, Q> {
  req: Request;
  res: Response;
  body: B;
  query: Q;
  params: Record<string, string>;
  userId: string;
}

interface RouteDef<B extends ZodTypeAny, Q extends ZodTypeAny> {
  summary: string;
  tag: string;
  auth?: boolean;
  body?: B;
  query?: Q;
  status?: number;
  multipart?: boolean;
  middleware?: RequestHandler[];
  handler: (ctx: Ctx<z.output<B>, z.output<Q>>) => Promise<unknown> | unknown;
}

const tokenParams = new Set(['token']);

function paramSchema(path: string) {
  const names = [...path.matchAll(/:(\w+)/g)].map((m) => m[1]!);
  const shape: Record<string, ZodTypeAny> = {};
  for (const n of names)
    shape[n] = tokenParams.has(n) ? z.string().min(20).max(200) : z.string().uuid();
  return { names, schema: z.object(shape) };
}

function parse<S extends ZodTypeAny>(schema: S, value: unknown, where: string): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    // Malformed IDs in the URL are indistinguishable from "not found" for clients.
    throw badRequest(`Invalid ${where}`, result.error.flatten());
  }
  return result.data;
}

export function route<B extends ZodTypeAny = z.ZodUndefined, Q extends ZodTypeAny = z.ZodUndefined>(
  router: Router,
  method: Method,
  path: string,
  def: RouteDef<B, Q>,
) {
  const auth = def.auth ?? true;
  const { names, schema: pSchema } = paramSchema(path);
  registry.push({
    method,
    path,
    summary: def.summary,
    tag: def.tag,
    auth,
    body: def.body,
    query: def.query,
    params: names,
    status: def.status ?? (method === 'post' ? 201 : 200),
    multipart: def.multipart,
  });

  const handler: RequestHandler = async (req, res) => {
    const params = parse(pSchema, req.params, 'path parameters') as Record<string, string>;
    const body = def.body ? parse(def.body, req.body ?? {}, 'request body') : undefined;
    const query = def.query ? parse(def.query, req.query, 'query string') : undefined;
    const result = await def.handler({
      req,
      res,
      body: body as z.output<B>,
      query: query as z.output<Q>,
      params,
      userId: req.auth?.userId ?? '',
    });
    if (res.headersSent) return;
    const status = def.status ?? (method === 'post' ? 201 : 200);
    if (status === 204 || result === undefined) return void res.status(204).end();
    if (result instanceof Paged) {
      return void res
        .status(status)
        .json({ data: result.data, meta: { nextCursor: result.nextCursor } });
    }
    res.status(status).json({ data: result });
  };

  const chain: RequestHandler[] = [
    ...(auth ? [requireAuth] : []),
    ...(def.middleware ?? []),
    handler,
  ];
  router[method](path, ...chain);
}
