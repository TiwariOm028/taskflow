import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { sessions } from '../db/schema.js';
import { unauthorized } from '../lib/errors.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: { userId: string; sessionId: string };
    }
  }
}

export interface AccessClaims {
  sub: string;
  sid: string;
}

export function signAccessToken(userId: string, sessionId: string) {
  return jwt.sign({ sid: sessionId } satisfies Omit<AccessClaims, 'sub'>, env.JWT_ACCESS_SECRET, {
    subject: userId,
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    algorithm: 'HS256',
  });
}

/** Verifies the JWT and that its session is still active (so logout/revocation takes effect immediately). */
export async function verifyAccessToken(
  token: string,
): Promise<{ userId: string; sessionId: string }> {
  let claims: AccessClaims;
  try {
    claims = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] }) as AccessClaims;
  } catch {
    throw unauthorized('Invalid or expired access token');
  }
  const session = await db.query.sessions.findFirst({
    where: eq(sessions.id, claims.sid),
    columns: { userId: true, revokedAt: true, expiresAt: true },
  });
  if (
    !session ||
    session.userId !== claims.sub ||
    session.revokedAt ||
    session.expiresAt < new Date()
  ) {
    throw unauthorized('Session is no longer valid');
  }
  return { userId: claims.sub, sessionId: claims.sid };
}

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(unauthorized());
  try {
    req.auth = await verifyAccessToken(header.slice(7));
    next();
  } catch (err) {
    next(err);
  }
};
