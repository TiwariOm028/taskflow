import { and, eq, gt, isNotNull, isNull, lte, ne } from 'drizzle-orm';
import { db } from '../db/client.js';
import { projects, tasks } from '../db/schema.js';
import { logger } from '../lib/logger.js';
import { notify } from '../modules/notifications/notifications.service.js';

/**
 * Notifies assignees of tasks due within 24h. Idempotent: dedupKey includes the due date,
 * so re-runs (or multiple instances) never send duplicates, and changing the due date re-arms it.
 */
export async function runDueSoonReminders(now = new Date()) {
  const soon = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const due = await db
    .select({
      id: tasks.id,
      number: tasks.number,
      title: tasks.title,
      dueAt: tasks.dueAt,
      assigneeId: tasks.assigneeId,
      workspaceId: tasks.workspaceId,
      projectId: projects.id,
      key: projects.key,
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(
      and(
        isNull(tasks.archivedAt),
        ne(tasks.status, 'DONE'),
        isNotNull(tasks.assigneeId),
        gt(tasks.dueAt, now),
        lte(tasks.dueAt, soon),
        isNull(projects.archivedAt),
      ),
    )
    .limit(1000);
  for (const t of due) {
    await notify({
      userIds: [t.assigneeId!],
      type: 'TASK_DUE_SOON',
      workspaceId: t.workspaceId,
      payload: {
        title: `${t.key}-${t.number} is due soon: ${t.title}`,
        link: `/w/${t.workspaceId}/projects/${t.projectId}?task=${t.id}`,
        taskId: t.id,
        dueAt: t.dueAt!.toISOString(),
      },
      dedupKey: `due:${t.id}:${t.dueAt!.toISOString()}`,
    });
  }
  return due.length;
}

export function startReminderJob(intervalMs: number) {
  const tick = () =>
    runDueSoonReminders().catch((err) => logger.error({ err }, 'due-soon reminder job failed'));
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
