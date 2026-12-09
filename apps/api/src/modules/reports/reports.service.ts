import { and, asc, count, gte, inArray, isNull, lte, ne, sql } from 'drizzle-orm';
import { TASK_PRIORITIES, TASK_STATUSES } from '@taskflow/shared';
import { db, userSummaryColumns } from '../../db/client.js';
import { tasks, users } from '../../db/schema.js';
import { badRequest } from '../../lib/errors.js';
import { requireProjectAccess, visibleProjectIds } from '../access/access.service.js';

/**
 * Metric definitions (also shown in the UI):
 * - total: non-archived tasks in scope.     - completion %: DONE / total.
 * - overdue: not DONE and dueAt < now.      - workload: open tasks per assignee (+ overdue subset).
 * - trend: per week in [from, to], tasks created vs tasks completed (by completedAt).
 */
function range(from?: string, to?: string) {
  const end = to ? new Date(to) : new Date();
  const start = from ? new Date(from) : new Date(end.getTime() - 8 * 7 * 86400000);
  if (start >= end) throw badRequest('from must be before to');
  if (end.getTime() - start.getTime() > 366 * 86400000)
    throw badRequest('Range is limited to one year');
  return { start, end };
}

async function aggregate(projectIds: string[], from?: string, to?: string) {
  const { start, end } = range(from, to);
  const base = {
    range: { from: start, to: end },
    byStatus: TASK_STATUSES.map((status) => ({ status, count: 0 })),
    byPriority: TASK_PRIORITIES.map((priority) => ({ priority, count: 0 })),
  };
  if (!projectIds.length)
    return { ...base, total: 0, done: 0, overdue: 0, completion: 0, workload: [], trend: [] };

  const scope = and(inArray(tasks.projectId, projectIds), isNull(tasks.archivedAt));
  const idsArray = sql`ARRAY[${sql.join(
    projectIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  )}]`;
  const [byStatus, byPriority, workload, trend] = await Promise.all([
    db.select({ status: tasks.status, n: count() }).from(tasks).where(scope).groupBy(tasks.status),
    db
      .select({ priority: tasks.priority, n: count() })
      .from(tasks)
      .where(scope)
      .groupBy(tasks.priority),
    db
      .select({
        assigneeId: tasks.assigneeId,
        open: count(),
        overdue: sql<number>`count(*) filter (where ${tasks.dueAt} < now())::int`,
      })
      .from(tasks)
      .where(and(scope, ne(tasks.status, 'DONE')))
      .groupBy(tasks.assigneeId),
    db.execute<{ week: Date; created: number; completed: number }>(sql`
      WITH weeks AS (
        SELECT generate_series(date_trunc('week', ${start.toISOString()}::timestamptz), date_trunc('week', ${end.toISOString()}::timestamptz), interval '1 week') AS week
      )
      SELECT w.week,
        (SELECT count(*)::int FROM tasks t WHERE t.project_id = ANY(${idsArray}) AND t.archived_at IS NULL
           AND date_trunc('week', t.created_at) = w.week) AS created,
        (SELECT count(*)::int FROM tasks t WHERE t.project_id = ANY(${idsArray}) AND t.archived_at IS NULL
           AND t.completed_at IS NOT NULL AND date_trunc('week', t.completed_at) = w.week) AS completed
      FROM weeks w ORDER BY w.week`),
  ]);
  const total = byStatus.reduce((s, r) => s + r.n, 0);
  const done = byStatus.find((r) => r.status === 'DONE')?.n ?? 0;
  const overdue = workload.reduce((s, r) => s + r.overdue, 0);
  const ids = workload.map((r) => r.assigneeId).filter((x): x is string => !!x);
  const people = ids.length
    ? await db.query.users.findMany({ where: inArray(users.id, ids), columns: userSummaryColumns })
    : [];
  return {
    ...base,
    total,
    done,
    overdue,
    completion: total ? Math.round((done / total) * 100) : 0,
    byStatus: base.byStatus.map((s) => ({
      ...s,
      count: byStatus.find((r) => r.status === s.status)?.n ?? 0,
    })),
    byPriority: base.byPriority.map((p) => ({
      ...p,
      count: byPriority.find((r) => r.priority === p.priority)?.n ?? 0,
    })),
    workload: workload
      .map((r) => ({
        user: people.find((u) => u.id === r.assigneeId) ?? null,
        open: r.open,
        overdue: r.overdue,
      }))
      .sort((a, b) => b.open - a.open),
    trend: trend.rows.map((t) => ({
      week: new Date(t.week),
      created: Number(t.created),
      completed: Number(t.completed),
    })),
  };
}

export async function projectAnalytics(
  userId: string,
  projectId: string,
  from?: string,
  to?: string,
) {
  await requireProjectAccess(userId, projectId);
  return aggregate([projectId], from, to);
}

export async function workspaceReport(
  userId: string,
  workspaceId: string,
  from?: string,
  to?: string,
) {
  return aggregate(await visibleProjectIds(userId, workspaceId), from, to);
}

export async function calendar(
  userId: string,
  workspaceId: string,
  from: string,
  to: string,
  projectId?: string,
) {
  const { start, end } = range(from, to);
  let ids = await visibleProjectIds(userId, workspaceId);
  if (projectId) ids = ids.filter((id) => id === projectId);
  if (!ids.length) return [];
  return db.query.tasks.findMany({
    where: and(
      inArray(tasks.projectId, ids),
      isNull(tasks.archivedAt),
      gte(tasks.dueAt, start),
      lte(tasks.dueAt, end),
    ),
    orderBy: asc(tasks.dueAt),
    limit: 1000,
    columns: { id: true, number: true, title: true, status: true, priority: true, dueAt: true },
    with: {
      project: { columns: { id: true, key: true, color: true, name: true } },
      assignee: { columns: userSummaryColumns },
    },
  });
}
