import { randomUUID } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { emailTokens, sessions, users } from '../../db/schema.js';
import { env } from '../../config/env.js';
import { AppError, badRequest, conflict, unauthorized } from '../../lib/errors.js';
import {
  dummyVerify,
  hashPassword,
  randomToken,
  sha256,
  verifyPassword,
} from '../../lib/crypto.js';
import { appLink, mailer } from '../../lib/mailer.js';
import { signAccessToken } from '../../middleware/auth.js';
import { getUserOrThrow, publicUser } from '../users/users.service.js';

const DAY = 24 * 60 * 60 * 1000;
const REFRESH_RACE_GRACE_MS = 10_000;
type EmailTokenType = 'VERIFY_EMAIL' | 'RESET_PASSWORD';

interface ClientMeta {
  userAgent?: string;
  ip?: string;
}

async function createSession(userId: string, meta: ClientMeta, familyId: string = randomUUID()) {
  const refreshToken = randomToken();
  const [session] = await db
    .insert(sessions)
    .values({
      userId,
      familyId,
      tokenHash: sha256(refreshToken),
      expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * DAY),
      userAgent: meta.userAgent?.slice(0, 300),
      ip: meta.ip?.slice(0, 64),
    })
    .returning();
  return { refreshToken, accessToken: signAccessToken(userId, session!.id), session: session! };
}

async function issueEmailToken(userId: string, type: EmailTokenType, ttlMs: number) {
  const token = randomToken();
  await db
    .insert(emailTokens)
    .values({ userId, type, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttlMs) });
  return token;
}

async function sendVerification(user: { id: string; email: string; name: string }) {
  const token = await issueEmailToken(user.id, 'VERIFY_EMAIL', DAY);
  await mailer.send({
    to: user.email,
    subject: 'Verify your TaskFlow email',
    text: `Hi ${user.name},\n\nConfirm your email address:\n${appLink(`/verify-email?token=${token}`)}\n\nThis link expires in 24 hours.`,
  });
}

const findByEmail = (email: string) => db.query.users.findFirst({ where: eq(users.email, email) });

export async function register(
  input: { name: string; email: string; password: string },
  meta: ClientMeta,
) {
  if (await findByEmail(input.email)) throw conflict('An account with this email already exists');
  const [user] = await db
    .insert(users)
    .values({
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
    })
    .returning();
  await sendVerification(user!);
  return { user: publicUser(user!), ...(await createSession(user!.id, meta)) };
}

export async function login(input: { email: string; password: string }, meta: ClientMeta) {
  const user = await findByEmail(input.email);
  const ok = user
    ? await verifyPassword(user.passwordHash, input.password)
    : await dummyVerify(input.password);
  if (!user || !ok) throw unauthorized('Incorrect email or password');
  return { user: publicUser(user), ...(await createSession(user.id, meta)) };
}

export async function refresh(rawToken: string | undefined, meta: ClientMeta) {
  if (!rawToken) throw unauthorized('No session');
  const session = await db.query.sessions.findFirst({
    where: eq(sessions.tokenHash, sha256(rawToken)),
  });
  if (!session) throw unauthorized('Session not found');
  if (session.revokedAt) {
    if (Date.now() - session.revokedAt.getTime() < REFRESH_RACE_GRACE_MS) {
      // Another tab just rotated this token; the browser now holds the new cookie. Retry, don't punish.
      throw new AppError(401, 'UNAUTHORIZED', 'REFRESH_RACE');
    }
    // Reuse of a rotated token: assume theft and revoke the whole family.
    await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.familyId, session.familyId), isNull(sessions.revokedAt)));
    throw unauthorized('Session revoked');
  }
  if (session.expiresAt < new Date()) throw unauthorized('Session expired');

  const claimed = await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.id, session.id), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  if (!claimed.length) throw new AppError(401, 'UNAUTHORIZED', 'REFRESH_RACE');
  const user = await getUserOrThrow(session.userId);
  return { user: publicUser(user), ...(await createSession(user.id, meta, session.familyId)) };
}

export async function logout(rawToken: string | undefined) {
  if (!rawToken) return;
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.tokenHash, sha256(rawToken)), isNull(sessions.revokedAt)));
}

async function consumeEmailToken(raw: string, type: EmailTokenType) {
  const [record] = await db
    .update(emailTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(emailTokens.tokenHash, sha256(raw)),
        eq(emailTokens.type, type),
        isNull(emailTokens.usedAt),
        gt(emailTokens.expiresAt, new Date()),
      ),
    )
    .returning();
  if (!record) throw badRequest('This link is invalid or has expired');
  return record;
}

export async function verifyEmail(token: string) {
  const record = await consumeEmailToken(token, 'VERIFY_EMAIL');
  await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, record.userId));
}

export async function resendVerification(userId: string) {
  const user = await getUserOrThrow(userId);
  if (!user.emailVerifiedAt) await sendVerification(user);
}

export async function forgotPassword(email: string) {
  const user = await findByEmail(email);
  if (!user) return; // identical response either way
  const token = await issueEmailToken(user.id, 'RESET_PASSWORD', 60 * 60 * 1000);
  await mailer.send({
    to: user.email,
    subject: 'Reset your TaskFlow password',
    text: `Someone requested a password reset for your account.\n\nReset it here (valid 1 hour):\n${appLink(`/reset-password?token=${token}`)}\n\nIf this wasn't you, ignore this email.`,
  });
}

export async function resetPassword(token: string, password: string) {
  const record = await consumeEmailToken(token, 'RESET_PASSWORD');
  const hash = await hashPassword(password);
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash: hash, emailVerifiedAt: new Date() })
      .where(eq(users.id, record.userId));
    await tx
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.userId, record.userId), isNull(sessions.revokedAt)));
  });
}
