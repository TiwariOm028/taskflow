import { and, desc, eq, gt, isNull, ne } from 'drizzle-orm';
import type { UpdateProfileInput } from '@taskflow/shared';
import { db } from '../../db/client.js';
import { sessions, users, type User } from '../../db/schema.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { hashPassword, verifyPassword } from '../../lib/crypto.js';

export const publicUser = (u: User) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  avatarUrl: u.avatarUrl,
  timezone: u.timezone,
  emailVerified: !!u.emailVerifiedAt,
  notificationPrefs: u.notificationPrefs,
  createdAt: u.createdAt,
});

export async function getUserOrThrow(userId: string) {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user) throw notFound('User');
  return user;
}

export const getMe = async (userId: string) => publicUser(await getUserOrThrow(userId));

export async function updateMe(userId: string, input: UpdateProfileInput) {
  const [user] = await db.update(users).set(input).where(eq(users.id, userId)).returning();
  return publicUser(user!);
}

export async function changePassword(
  userId: string,
  sessionId: string,
  current: string,
  next: string,
) {
  const user = await getUserOrThrow(userId);
  if (!(await verifyPassword(user.passwordHash, current)))
    throw badRequest('Current password is incorrect');
  const hash = await hashPassword(next);
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash: hash }).where(eq(users.id, userId));
    await tx
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(
        and(eq(sessions.userId, userId), isNull(sessions.revokedAt), ne(sessions.id, sessionId)),
      );
  });
}

export async function listSessions(userId: string, currentSessionId: string) {
  const rows = await db
    .select({
      id: sessions.id,
      userAgent: sessions.userAgent,
      ip: sessions.ip,
      createdAt: sessions.createdAt,
      lastUsedAt: sessions.lastUsedAt,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .where(
      and(
        eq(sessions.userId, userId),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(sessions.createdAt));
  return rows.map((s) => ({ ...s, current: s.id === currentSessionId }));
}

export async function revokeSession(userId: string, sessionId: string) {
  const r = await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  if (!r.length) throw notFound('Session');
}
