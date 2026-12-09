import { and, count, desc, eq, inArray, isNull, lt, or } from 'drizzle-orm';
import type { NotificationType } from '@taskflow/shared';
import { db, isUniqueViolation } from '../../db/client.js';
import { notifications, users } from '../../db/schema.js';
import { notFound } from '../../lib/errors.js';
import { mailer, appLink } from '../../lib/mailer.js';
import { publish, rooms } from '../../realtime/bus.js';
import { logger } from '../../lib/logger.js';

export interface NotifyInput {
  userIds: string[];
  actorId?: string;
  type: NotificationType;
  workspaceId: string | null;
  payload: Record<string, unknown> & { title: string; link?: string };
  /** Unique per recipient: `${dedupKey}:${userId}`. Retries with the same key are no-ops. */
  dedupKey?: string;
}

/** Creates in-app notifications (respecting preferences), emits realtime events, sends opt-in emails. */
export async function notify(input: NotifyInput) {
  const recipients = [...new Set(input.userIds)].filter((id) => id !== input.actorId);
  if (!recipients.length) return;
  const rows = await db
    .select({ id: users.id, email: users.email, prefs: users.notificationPrefs })
    .from(users)
    .where(inArray(users.id, recipients));
  for (const u of rows) {
    if (u.prefs.inApp?.[input.type] !== false) {
      try {
        const [n] = await db
          .insert(notifications)
          .values({
            userId: u.id,
            workspaceId: input.workspaceId,
            type: input.type,
            payload: input.payload,
            dedupKey: input.dedupKey ? `${input.dedupKey}:${u.id}` : null,
          })
          .returning({ id: notifications.id });
        publish([rooms.user(u.id)], 'notification.created', { id: n!.id, type: input.type });
      } catch (err) {
        if (isUniqueViolation(err)) continue; // already delivered (idempotent retry)
        throw err;
      }
    }
    if (u.prefs.email?.[input.type] === true) {
      mailer
        .send({
          to: u.email,
          subject: `TaskFlow: ${input.payload.title}`,
          text: `${input.payload.title}\n\n${input.payload.link ? appLink(input.payload.link) : ''}`,
        })
        .catch((err) => logger.warn({ err }, 'notification email failed'));
    }
  }
}

export async function listNotifications(
  userId: string,
  opts: { cursor?: string; limit: number; unread?: boolean },
) {
  let cursorCond;
  if (opts.cursor) {
    const c = await db.query.notifications.findFirst({
      where: and(eq(notifications.id, opts.cursor), eq(notifications.userId, userId)),
    });
    if (c) {
      cursorCond = or(
        lt(notifications.createdAt, c.createdAt),
        and(eq(notifications.createdAt, c.createdAt), lt(notifications.id, c.id)),
      );
    }
  }
  const items = await db.query.notifications.findMany({
    where: and(
      eq(notifications.userId, userId),
      opts.unread ? isNull(notifications.readAt) : undefined,
      cursorCond,
    ),
    orderBy: [desc(notifications.createdAt), desc(notifications.id)],
    limit: opts.limit + 1,
    columns: { dedupKey: false },
  });
  const page = items.slice(0, opts.limit);
  return { items: page, nextCursor: items.length > opts.limit ? page[page.length - 1]!.id : null };
}

export async function unreadCount(userId: string) {
  const [r] = await db
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return r?.n ?? 0;
}

export async function markRead(userId: string, id: string) {
  const r = await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
    .returning({ id: notifications.id });
  if (!r.length) throw notFound('Notification');
}

export const markAllRead = (userId: string) =>
  db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
