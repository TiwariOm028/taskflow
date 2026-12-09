import { zodToJsonSchema } from 'zod-to-json-schema';
import { registry } from './route.js';

export function buildOpenApi() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const r of registry) {
    const oaPath = r.path.replace(/:(\w+)/g, '{$1}');
    const op: Record<string, unknown> = {
      summary: r.summary,
      tags: [r.tag],
      security: r.auth ? [{ bearerAuth: [] }] : [],
      parameters: r.params.map((name) => ({
        name,
        in: 'path',
        required: true,
        schema: { type: 'string', ...(name === 'token' ? {} : { format: 'uuid' }) },
      })),
      responses: {
        [r.status]: { description: r.status === 204 ? 'No content' : 'Success ({ data })' },
        400: { description: 'Validation error' },
        ...(r.auth
          ? {
              401: { description: 'Unauthenticated' },
              404: { description: 'Not found / no access' },
            }
          : {}),
      },
    };
    if (r.query) {
      const js = zodToJsonSchema(r.query, { target: 'openApi3' }) as {
        properties?: Record<string, unknown>;
        required?: string[];
      };
      for (const [name, schema] of Object.entries(js.properties ?? {})) {
        (op.parameters as unknown[]).push({
          name,
          in: 'query',
          required: js.required?.includes(name) ?? false,
          schema,
        });
      }
    }
    if (r.body) {
      op.requestBody = {
        required: true,
        content: {
          'application/json': { schema: zodToJsonSchema(r.body, { target: 'openApi3' }) },
        },
      };
    } else if (r.multipart) {
      op.requestBody = {
        required: true,
        content: {
          'multipart/form-data': {
            schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
          },
        },
      };
    }
    paths[`/api/v1${oaPath}`] ??= {};
    paths[`/api/v1${oaPath}`]![r.method] = op;
  }
  return {
    openapi: '3.0.3',
    info: {
      title: 'TaskFlow API',
      version: '1.0.0',
      description:
        'Multi-tenant project management API. Responses use { data } envelopes; errors use { error: { code, message } }.',
    },
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    },
    paths,
  };
}
