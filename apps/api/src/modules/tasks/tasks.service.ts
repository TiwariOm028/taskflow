import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  ne,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { z } from 'zod';
import type {
  createTaskSchema,
  listTasksQuery,
  moveTaskSchema,
  updateTaskSchema,
} from '@taskflow/shared';
import { TASK_STATUS_LABEL } from '@taskflow/shared';
import { db, userSummaryColumns, type Tx } from '../../db/client.js';
import {
  attachments,
  comments,
  labels,
  projects,
  subtasks,
  taskLabels,
  tasks,
  type TaskStatusT,
} from '../../db/schema.js';
import { badRequest, forbidden, notFound } from '../../lib/errors.js';
import {
  assertAssignable,
  requireProjectAccess,
  requireTaskAccess,
} from '../access/access.service.js';
import { logActivity } from '../activity/activity.service.js';
import { notify } from '../notifications/notifications.service.js';
import { publish, rooms } from '../../realtime/bus.js';

const GAP = 1000;
const MIN_GAP = 1e-6;
const toDate = (v: string | null | undefined) =>
  v === undefined ? undefined : v === null ? null : new Date(v);

const listWith = {
  assignee: { columns: userSummaryColumns },
  labels: { with: { label: true } },
  subtasks: { columns: { done: true } },
} as const;

/** Adds comment/attachment counts and flattens labels for list/board payloads. */
async function decorate<T extends { id: string; labels: { label: typeof labels.$inferSelect }[] }>(
  rows: T[],
) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [cc, ac] = await Promise.all([
    db
      .select({ taskId: comments.taskId, n: count() })
      .from(comments)
      .where(and(inArray(comments.taskId, ids), isNull(comments.deletedAt)))
      .groupBy(comments.taskId),
    db
      .select({ taskId: attachments.taskId, n: count() })
      .from(attachments)
      .where(inArray(attachments.taskId, ids))
      .groupBy(attachments.taskId),
  ]);
  return rows.map((r) => ({
    ...r,
    labels: r.labels.map((l) => l.label),
    commentCount: cc.find((c) => c.taskId === r.id)?.n ?? 0,
    attachmentCount: ac.find((c) => c.taskId === r.id)?.n ?? 0,
  }));
}

async function loadListTask(id: string) {
  const t = await db.query.tasks.findFirst({ where: eq(tasks.id, id), with: listWith });
  return (await decorate([t!]))[0]!;
}

/** Serialize concurrent writes that affect ordering/numbering within a project. */
const lockProject = (tx: Tx, projectId: string) =>
  tx.execute(sql`SELECT 1 FROM projects WHERE id = ${projectId} FOR UPDATE`);

async function assertLabels(workspaceId: string, labelIds: string[] | undefined) {
  if (!labelIds?.length) return;
  const unique = [...new Set(labelIds)];
  const [r] = await db
    .select({ n: count() })
    .from(labels)
    .where(and(inArray(labels.id, unique), eq(labels.workspaceId, workspaceId)));
  if (r!.n !== unique.length) throw badRequest('One or more labels do not exist in this workspace');
}

const taskLink = (workspaceId: string, projectId: string, taskId: string) =>
  `/w/${workspaceId}/projects/${projectId}?task=${taskId}`;

async function lastPosition(tx: Tx, projectId: string, status: TaskStatusT) {
  const [last] = await tx
    .select({ p: tasks.position })
    .from(tasks)
    .where(and(eq(tasks.projectId, projectId), eq(tasks.status, status)))
    .orderBy(desc(tasks.position))
    .limit(1);
  return last?.p ?? 0;
}

export async function listTasks(
  userId: string,
  projectId: string,
  q: z.output<typeof listTasksQuery>,
) {
  await requireProjectAccess(userId, projectId);
  const assignee =
    q.assigneeId === 'unassigned'
      ? isNull(tasks.assigneeId)
      : q.assigneeId === 'me'
        ? eq(tasks.assigneeId, userId)
        : q.assigneeId
          ? eq(tasks.assigneeId, q.assigneeId)
          : undefined;
  const where = and(
    eq(tasks.projectId, projectId),
    isNull(tasks.archivedAt),
    q.status ? inArray(tasks.status, q.status) : undefined,
    q.priority ? inArray(tasks.priority, q.priority) : undefined,
    assignee,
    q.labelId
      ? inArray(
          tasks.id,
          db
            .select({ id: taskLabels.taskId })
            .from(taskLabels)
            .where(eq(taskLabels.labelId, q.labelId)),
        )
      : undefined,
    q.q ? ilike(tasks.title, `%${q.q.replace(/[%_\\]/g, '\\$&')}%`) : undefined,
    q.dueBefore ? lte(tasks.dueAt, new Date(q.dueBefore)) : undefined,
    q.dueAfter ? gte(tasks.dueAt, new Date(q.dueAfter)) : undefined,
  );
  const orderBy: SQL[] =
    q.sort === 'dueAt'
      ? [sql`${tasks.dueAt} asc nulls last`]
      : q.sort === 'createdAt'
        ? [desc(tasks.createdAt)]
        : q.sort === 'updatedAt'
          ? [desc(tasks.updatedAt)]
          : q.sort === 'priority'
            ? [
                sql`array_position(ARRAY['URGENT','HIGH','MEDIUM','LOW']::task_priority[], ${tasks.priority})`,
                asc(tasks.position),
              ]
            : [asc(tasks.status), asc(tasks.position)];
  const rows = await db.query.tasks.findMany({ where, orderBy, limit: q.limit, with: listWith });
  return decorate(rows);
}

export async function getTask(userId: string, taskId: string) {
  const { canManage, task: t } = await requireTaskAccess(userId, taskId);
  const task = await db.query.tasks.findFirst({
    where: eq(tasks.id, taskId),
    with: {
      ...listWith,
      reporter: { columns: userSummaryColumns },
      subtasks: {
        orderBy: asc(subtasks.position),
        with: { assignee: { columns: userSummaryColumns } },
      },
      project: { columns: { id: true, key: true, name: true, color: true, workspaceId: true } },
    },
  });
  const [decorated] = await decorate([task!]);
  return {
    ...decorated!,
    subtasks: task!.subtasks,
    canDelete: canManage || t.reporterId === userId,
  };
}

export async function createTask(
  userId: string,
  projectId: string,
  input: z.output<typeof createTaskSchema>,
) {
  const { project } = await requireProjectAccess(userId, projectId);
  if (input.assigneeId) await assertAssignable(input.assigneeId, project);
  await assertLabels(project.workspaceId, input.labelIds);

  const created = await db.transaction(async (tx) => {
    await lockProject(tx, projectId);
    const [{ taskCounter } = { taskCounter: 0 }] = await tx
      .update(projects)
      .set({ taskCounter: sql`${projects.taskCounter} + 1` })
      .where(eq(projects.id, projectId))
      .returning({ taskCounter: projects.taskCounter });
    const [t] = await tx
      .insert(tasks)
      .values({
        workspaceId: project.workspaceId,
        projectId,
        number: taskCounter,
        title: input.title,
        description: input.description,
        status: input.status,
        priority: input.priority,
        assigneeId: input.assigneeId ?? null,
        reporterId: userId,
        startAt: toDate(input.startAt),
        dueAt: toDate(input.dueAt),
        estimate: input.estimate ?? null,
        position: (await lastPosition(tx, projectId, input.status)) + GAP,
        completedAt: input.status === 'DONE' ? new Date() : null,
      })
      .returning();
    if (input.labelIds?.length) {
      await tx
        .insert(taskLabels)
        .values([...new Set(input.labelIds)].map((labelId) => ({ taskId: t!.id, labelId })));
    }
    await logActivity(tx, {
      workspaceId: project.workspaceId,
      projectId,
      taskId: t!.id,
      actorId: userId,
      entityType: 'task',
      entityId: t!.id,
      action: 'created',
      metadata: { title: t!.title, key: `${project.key}-${taskCounter}` },
    });
    return t!;
  });

  if (created.assigneeId) {
    await notify({
      userIds: [created.assigneeId],
      actorId: userId,
      type: 'TASK_ASSIGNED',
      workspaceId: project.workspaceId,
      payload: {
        title: `You were assigned ${project.key}-${created.number}: ${created.title}`,
        link: taskLink(project.workspaceId, projectId, created.id),
        taskId: created.id,
      },
    });
  }
  publish([rooms.project(projectId)], 'task.created', {
    projectId,
    taskId: created.id,
    actorId: userId,
  });
  return loadListTask(created.id);
}

export async function updateTask(
  userId: string,
  taskId: string,
  input: z.output<typeof updateTaskSchema>,
) {
  const { project, canManage } = await requireTaskAccess(userId, taskId);
  const before = (await db.query.tasks.findFirst({
    where: eq(tasks.id, taskId),
    with: { labels: true },
  }))!;
  if (input.assigneeId) await assertAssignable(input.assigneeId, project);
  await assertLabels(project.workspaceId, input.labelIds);
  if (input.archived !== undefined && !canManage && before.reporterId !== userId) {
    throw forbidden('Only project managers or the reporter can archive a task');
  }

  const changes: Record<string, { from: unknown; to: unknown }> = {};
  const norm = (v: unknown) => (v instanceof Date ? v.toISOString() : (v ?? null));
  const track = (field: string, from: unknown, to: unknown) => {
    if (to !== undefined && norm(from) !== norm(to))
      changes[field] = { from: norm(from), to: norm(to) };
  };
  const dueAt = toDate(input.dueAt);
  const startAt = toDate(input.startAt);
  track('title', before.title, input.title);
  if (input.description !== undefined && (input.description ?? null) !== before.description)
    changes.description = { from: null, to: null };
  track('status', before.status, input.status);
  track('priority', before.priority, input.priority);
  track('assigneeId', before.assigneeId, input.assigneeId);
  track('dueAt', before.dueAt, dueAt);
  track('startAt', before.startAt, startAt);
  track('estimate', before.estimate, input.estimate);

  await db.transaction(async (tx) => {
    let position: number | undefined;
    if (input.status && input.status !== before.status) {
      await lockProject(tx, before.projectId);
      position = (await lastPosition(tx, before.projectId, input.status)) + GAP;
    }
    if (input.labelIds) {
      const next = [...new Set(input.labelIds)];
      await tx.delete(taskLabels).where(eq(taskLabels.taskId, taskId));
      if (next.length)
        await tx.insert(taskLabels).values(next.map((labelId) => ({ taskId, labelId })));
      const prev = before.labels
        .map((l) => l.labelId)
        .sort()
        .join(',');
      if (prev !== [...next].sort().join(','))
        changes.labels = { from: before.labels.length, to: next.length };
    }
    await tx
      .update(tasks)
      .set({
        title: input.title,
        description: input.description,
        status: input.status,
        priority: input.priority,
        assigneeId: input.assigneeId,
        startAt,
        dueAt,
        estimate: input.estimate,
        position,
        ...(input.status
          ? { completedAt: input.status === 'DONE' ? (before.completedAt ?? new Date()) : null }
          : {}),
        ...(input.archived !== undefined ? { archivedAt: input.archived ? new Date() : null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, taskId));
    if (input.archived !== undefined && input.archived !== !!before.archivedAt)
      changes.archived = { from: !!before.archivedAt, to: input.archived };
    if (Object.keys(changes).length) {
      await logActivity(tx, {
        workspaceId: project.workspaceId,
        projectId: project.id,
        taskId,
        actorId: userId,
        entityType: 'task',
        entityId: taskId,
        action: 'updated',
        metadata: { changes },
      });
    }
  });

  const task = await loadListTask(taskId);
  await afterChangeNotifications(userId, project, before, task, changes);
  publish([rooms.project(project.id)], 'task.updated', {
    projectId: project.id,
    taskId,
    actorId: userId,
  });
  return task;
}

async function afterChangeNotifications(
  actorId: string,
  project: { id: string; key: string; workspaceId: string },
  before: { reporterId: string },
  after: {
    id: string;
    number: number;
    title: string;
    assigneeId: string | null;
    status: TaskStatusT;
  },
  changes: Record<string, unknown>,
) {
  const link = taskLink(project.workspaceId, project.id, after.id);
  const key = `${project.key}-${after.number}`;
  if (changes.assigneeId && after.assigneeId) {
    await notify({
      userIds: [after.assigneeId],
      actorId,
      type: 'TASK_ASSIGNED',
      workspaceId: project.workspaceId,
      payload: { title: `You were assigned ${key}: ${after.title}`, link, taskId: after.id },
    });
  }
  if (changes.status) {
    await notify({
      userIds: [before.reporterId, after.assigneeId].filter((x): x is string => !!x),
      actorId,
      type: 'TASK_STATUS_CHANGED',
      workspaceId: project.workspaceId,
      payload: {
        title: `${key} moved to ${TASK_STATUS_LABEL[after.status]}`,
        link,
        taskId: after.id,
      },
    });
  }
}

export async function moveTask(
  userId: string,
  taskId: string,
  input: z.output<typeof moveTaskSchema>,
) {
  const { project } = await requireTaskAccess(userId, taskId);
  if (input.afterTaskId === taskId) throw badRequest('A task cannot be placed after itself');
  const before = (await db.query.tasks.findFirst({ where: eq(tasks.id, taskId) }))!;

  await db.transaction(async (tx) => {
    await lockProject(tx, project.id);
    const column = and(
      eq(tasks.projectId, project.id),
      eq(tasks.status, input.status),
      isNull(tasks.archivedAt),
      ne(tasks.id, taskId),
    );
    let position: number;
    if (input.afterTaskId) {
      const [anchor] = await tx
        .select({ p: tasks.position })
        .from(tasks)
        .where(and(column, eq(tasks.id, input.afterTaskId)));
      if (!anchor) throw badRequest('afterTaskId must be a task in the target column');
      const [next] = await tx
        .select({ p: tasks.position })
        .from(tasks)
        .where(and(column, gt(tasks.position, anchor.p)))
        .orderBy(asc(tasks.position))
        .limit(1);
      position = next ? (anchor.p + next.p) / 2 : anchor.p + GAP;
      if (next && next.p - anchor.p < MIN_GAP)
        position = await renumber(tx, project.id, input.status, taskId, input.afterTaskId);
    } else {
      const [first] = await tx
        .select({ p: tasks.position })
        .from(tasks)
        .where(column)
        .orderBy(asc(tasks.position))
        .limit(1);
      position = first ? first.p - GAP : GAP;
    }
    await tx
      .update(tasks)
      .set({
        status: input.status,
        position,
        completedAt: input.status === 'DONE' ? (before.completedAt ?? new Date()) : null,
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, taskId));
    if (before.status !== input.status) {
      await logActivity(tx, {
        workspaceId: project.workspaceId,
        projectId: project.id,
        taskId,
        actorId: userId,
        entityType: 'task',
        entityId: taskId,
        action: 'updated',
        metadata: { changes: { status: { from: before.status, to: input.status } } },
      });
    }
  });

  const task = await loadListTask(taskId);
  if (before.status !== task.status)
    await afterChangeNotifications(userId, project, before, task, { status: true });
  publish([rooms.project(project.id)], 'task.updated', {
    projectId: project.id,
    taskId,
    actorId: userId,
  });
  return task;
}

/** Re-spaces a column evenly; returns the position for the moved task (directly after `afterId`). */
async function renumber(
  tx: Tx,
  projectId: string,
  status: TaskStatusT,
  movingId: string,
  afterId: string,
) {
  const rows = await tx
    .select({ id: tasks.id })
    .from(tasks)
    .where(
      and(
        eq(tasks.projectId, projectId),
        eq(tasks.status, status),
        isNull(tasks.archivedAt),
        ne(tasks.id, movingId),
      ),
    )
    .orderBy(asc(tasks.position));
  let result = GAP;
  for (const [i, t] of rows.entries()) {
    const p = (i + 1) * GAP;
    await tx.update(tasks).set({ position: p }).where(eq(tasks.id, t.id));
    if (t.id === afterId) result = p + GAP / 2;
  }
  return result;
}

export async function deleteTask(userId: string, taskId: string) {
  const { project, canManage, task } = await requireTaskAccess(userId, taskId);
  if (!canManage && task.reporterId !== userId)
    throw forbidden('Only project managers or the reporter can delete a task');
  await db.transaction(async (tx) => {
    const [t] = await tx
      .delete(tasks)
      .where(eq(tasks.id, taskId))
      .returning({ title: tasks.title, number: tasks.number });
    await logActivity(tx, {
      workspaceId: project.workspaceId,
      projectId: project.id,
      actorId: userId,
      entityType: 'task',
      entityId: taskId,
      action: 'deleted',
      metadata: { title: t!.title, key: `${project.key}-${t!.number}` },
    });
  });
  publish([rooms.project(project.id)], 'task.deleted', {
    projectId: project.id,
    taskId,
    actorId: userId,
  });
}

// ---------- Subtasks ----------
async function subtaskContext(userId: string, subtaskId: string) {
  const st = await db.query.subtasks.findFirst({ where: eq(subtasks.id, subtaskId) });
  if (!st) throw notFound('Subtask');
  const access = await requireTaskAccess(userId, st.parentTaskId).catch(() => {
    throw notFound('Subtask');
  });
  return { st, ...access };
}

export async function createSubtask(userId: string, taskId: string, title: string) {
  const { project } = await requireTaskAccess(userId, taskId);
  const [last] = await db
    .select({ p: subtasks.position })
    .from(subtasks)
    .where(eq(subtasks.parentTaskId, taskId))
    .orderBy(desc(subtasks.position))
    .limit(1);
  const [st] = await db
    .insert(subtasks)
    .values({ parentTaskId: taskId, title, position: (last?.p ?? 0) + GAP })
    .returning();
  publish([rooms.project(project.id)], 'task.updated', {
    projectId: project.id,
    taskId,
    actorId: userId,
  });
  return st!;
}

export async function updateSubtask(
  userId: string,
  subtaskId: string,
  input: { title?: string; done?: boolean; assigneeId?: string | null },
) {
  const { st, project } = await subtaskContext(userId, subtaskId);
  if (input.assigneeId) await assertAssignable(input.assigneeId, project);
  const [updated] = await db
    .update(subtasks)
    .set({
      ...input,
      ...(input.done !== undefined ? { completedAt: input.done ? new Date() : null } : {}),
    })
    .where(eq(subtasks.id, subtaskId))
    .returning();
  publish([rooms.project(project.id)], 'task.updated', {
    projectId: project.id,
    taskId: st.parentTaskId,
    actorId: userId,
  });
  return updated!;
}

export async function deleteSubtask(userId: string, subtaskId: string) {
  const { st, project } = await subtaskContext(userId, subtaskId);
  await db.delete(subtasks).where(eq(subtasks.id, subtaskId));
  publish([rooms.project(project.id)], 'task.updated', {
    projectId: project.id,
    taskId: st.parentTaskId,
    actorId: userId,
  });
}
