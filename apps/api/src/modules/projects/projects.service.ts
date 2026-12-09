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
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { z } from 'zod';
import type { createProjectSchema, listProjectsQuery, updateProjectSchema } from '@taskflow/shared';
import { db, isUniqueViolation, userSummaryColumns } from '../../db/client.js';
import {
  activityLogs,
  projectMembers,
  projects,
  tasks,
  users,
  type ProjectRoleT,
} from '../../db/schema.js';
import { conflict, notFound } from '../../lib/errors.js';
import {
  getMembership,
  projectVisibleTo,
  requireProjectAccess,
  requireWorkspaceRole,
} from '../access/access.service.js';
import { logActivity } from '../activity/activity.service.js';
import { notify } from '../notifications/notifications.service.js';
import { publish, rooms } from '../../realtime/bus.js';

const toDate = (v: string | null | undefined) =>
  v === undefined ? undefined : v === null ? null : new Date(v);

export async function taskCounts(projectIds: string[]) {
  const map = new Map<string, { total: number; done: number; overdue: number }>();
  for (const id of projectIds) map.set(id, { total: 0, done: 0, overdue: 0 });
  if (!projectIds.length) return map;
  const rows = await db
    .select({
      projectId: tasks.projectId,
      total: count(),
      done: sql<number>`count(*) filter (where ${tasks.status} = 'DONE')::int`,
      overdue: sql<number>`count(*) filter (where ${tasks.status} <> 'DONE' and ${tasks.dueAt} < now())::int`,
    })
    .from(tasks)
    .where(and(inArray(tasks.projectId, projectIds), isNull(tasks.archivedAt)))
    .groupBy(tasks.projectId);
  for (const r of rows) map.set(r.projectId, { total: r.total, done: r.done, overdue: r.overdue });
  return map;
}

export async function listProjects(
  userId: string,
  workspaceId: string,
  q: z.output<typeof listProjectsQuery>,
) {
  const m = await requireWorkspaceRole(userId, workspaceId);
  // Keyset pagination on (sortKey, id).
  let cursorCond: SQL | undefined;
  if (q.cursor) {
    const c = await db.query.projects.findFirst({
      where: and(eq(projects.id, q.cursor), eq(projects.workspaceId, workspaceId)),
    });
    if (c) {
      cursorCond =
        q.sort === 'name'
          ? or(gt(projects.name, c.name), and(eq(projects.name, c.name), gt(projects.id, c.id)))
          : q.sort === 'dueAt'
            ? sql`(coalesce(${projects.dueAt}, 'infinity'::timestamptz), ${projects.id}) > (coalesce(${c.dueAt}::timestamptz, 'infinity'::timestamptz), ${c.id}::uuid)`
            : or(
                lt(projects.updatedAt, c.updatedAt),
                and(eq(projects.updatedAt, c.updatedAt), gt(projects.id, c.id)),
              );
    }
  }
  const orderBy =
    q.sort === 'name'
      ? [asc(projects.name), asc(projects.id)]
      : q.sort === 'dueAt'
        ? [sql`coalesce(${projects.dueAt}, 'infinity'::timestamptz) asc`, asc(projects.id)]
        : [desc(projects.updatedAt), asc(projects.id)];
  const rows = await db.query.projects.findMany({
    where: and(
      eq(projects.workspaceId, workspaceId),
      q.archived === 'true' ? isNotNull(projects.archivedAt) : isNull(projects.archivedAt),
      q.q ? ilike(projects.name, `%${q.q.replace(/[%_\\]/g, '\\$&')}%`) : undefined,
      projectVisibleTo(userId, m.role),
      cursorCond,
    ),
    orderBy,
    limit: q.limit + 1,
    with: { owner: { columns: userSummaryColumns } },
  });
  const page = rows.slice(0, q.limit);
  const counts = await taskCounts(page.map((p) => p.id));
  return {
    items: page.map((p) => ({ ...p, taskCounts: counts.get(p.id)! })),
    nextCursor: rows.length > q.limit ? page[page.length - 1]!.id : null,
  };
}

export async function createProject(
  userId: string,
  workspaceId: string,
  input: z.output<typeof createProjectSchema>,
) {
  await requireWorkspaceRole(userId, workspaceId, 'MANAGER');
  try {
    return await db.transaction(async (tx) => {
      const [project] = await tx
        .insert(projects)
        .values({
          workspaceId,
          ownerId: userId,
          name: input.name,
          key: input.key,
          description: input.description,
          visibility: input.visibility,
          color: input.color,
          startAt: toDate(input.startAt),
          dueAt: toDate(input.dueAt),
        })
        .returning();
      await tx.insert(projectMembers).values({ projectId: project!.id, userId, role: 'MANAGER' });
      await logActivity(tx, {
        workspaceId,
        projectId: project!.id,
        actorId: userId,
        entityType: 'project',
        entityId: project!.id,
        action: 'created',
        metadata: { name: project!.name },
      });
      return project!;
    });
  } catch (err) {
    if (isUniqueViolation(err))
      throw conflict(`Project key ${input.key} is already used in this workspace`);
    throw err;
  }
}

async function membersOf(projectId: string) {
  return db
    .select({
      role: projectMembers.role,
      addedAt: projectMembers.addedAt,
      user: { id: users.id, name: users.name, email: users.email, avatarUrl: users.avatarUrl },
    })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(eq(projectMembers.projectId, projectId))
    .orderBy(asc(projectMembers.addedAt));
}

export async function getProject(userId: string, projectId: string) {
  const access = await requireProjectAccess(userId, projectId, 'view', { allowArchived: true });
  const [owner, members] = await Promise.all([
    db.query.users.findFirst({
      where: eq(users.id, access.project.ownerId),
      columns: userSummaryColumns,
    }),
    membersOf(projectId),
  ]);
  return {
    ...access.project,
    owner,
    members,
    canManage: access.canManage,
    myRole: access.projectRole,
    workspaceRole: access.workspaceRole,
  };
}

export async function updateProject(
  userId: string,
  projectId: string,
  input: z.output<typeof updateProjectSchema>,
) {
  const { project } = await requireProjectAccess(userId, projectId, 'manage');
  const [updated] = await db
    .update(projects)
    .set({ ...input, startAt: toDate(input.startAt), dueAt: toDate(input.dueAt) })
    .where(eq(projects.id, projectId))
    .returning();
  await logActivity(db, {
    workspaceId: project.workspaceId,
    projectId,
    actorId: userId,
    entityType: 'project',
    entityId: projectId,
    action: 'updated',
    metadata: { fields: Object.keys(input) },
  });
  publish([rooms.project(projectId)], 'project.updated', { projectId });
  return updated!;
}

export async function setArchived(userId: string, projectId: string, archived: boolean) {
  const { project } = await requireProjectAccess(userId, projectId, 'manage', {
    allowArchived: true,
  });
  await db
    .update(projects)
    .set({ archivedAt: archived ? new Date() : null })
    .where(eq(projects.id, projectId));
  await logActivity(db, {
    workspaceId: project.workspaceId,
    projectId,
    actorId: userId,
    entityType: 'project',
    entityId: projectId,
    action: archived ? 'archived' : 'restored',
  });
  publish([rooms.project(projectId), rooms.workspace(project.workspaceId)], 'project.updated', {
    projectId,
  });
}

export async function listProjectMembers(userId: string, projectId: string) {
  await requireProjectAccess(userId, projectId);
  return membersOf(projectId);
}

export async function addProjectMember(
  actorId: string,
  projectId: string,
  targetUserId: string,
  role: ProjectRoleT,
) {
  const { project } = await requireProjectAccess(actorId, projectId, 'manage');
  if (!(await getMembership(targetUserId, project.workspaceId))) throw notFound('Workspace member');
  const [member] = await db
    .insert(projectMembers)
    .values({ projectId, userId: targetUserId, role })
    .onConflictDoUpdate({
      target: [projectMembers.projectId, projectMembers.userId],
      set: { role },
    })
    .returning();
  await logActivity(db, {
    workspaceId: project.workspaceId,
    projectId,
    actorId,
    entityType: 'member',
    entityId: targetUserId,
    action: 'project_member_set',
    metadata: { role },
  });
  await notify({
    userIds: [targetUserId],
    actorId,
    type: 'PROJECT_MEMBERSHIP',
    workspaceId: project.workspaceId,
    payload: {
      title: `You were added to ${project.name} as ${role.toLowerCase()}`,
      link: `/w/${project.workspaceId}/projects/${projectId}`,
    },
  });
  return member!;
}

export async function removeProjectMember(
  actorId: string,
  projectId: string,
  targetUserId: string,
) {
  const { project } = await requireProjectAccess(
    actorId,
    projectId,
    actorId === targetUserId ? 'view' : 'manage',
  );
  const r = await db
    .delete(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, targetUserId)))
    .returning({ id: projectMembers.id });
  if (!r.length) throw notFound('Project member');
  await logActivity(db, {
    workspaceId: project.workspaceId,
    projectId,
    actorId,
    entityType: 'member',
    entityId: targetUserId,
    action: 'project_member_removed',
  });
}

export async function projectOverview(userId: string, projectId: string) {
  await requireProjectAccess(userId, projectId);
  const [counts, upcoming, recentActivity] = await Promise.all([
    taskCounts([projectId]),
    db.query.tasks.findMany({
      where: and(
        eq(tasks.projectId, projectId),
        isNull(tasks.archivedAt),
        ne(tasks.status, 'DONE'),
        gte(tasks.dueAt, new Date()),
      ),
      orderBy: asc(tasks.dueAt),
      limit: 5,
      columns: { id: true, number: true, title: true, dueAt: true, priority: true, status: true },
      with: { assignee: { columns: userSummaryColumns } },
    }),
    db.query.activityLogs.findMany({
      where: eq(activityLogs.projectId, projectId),
      orderBy: desc(activityLogs.createdAt),
      limit: 10,
      with: { actor: { columns: userSummaryColumns } },
    }),
  ]);
  const c = counts.get(projectId)!;
  return {
    ...c,
    completion: c.total ? Math.round((c.done / c.total) * 100) : 0,
    upcoming,
    recentActivity,
  };
}
