import { randomBytes } from 'node:crypto';
import { and, asc, count, desc, eq, gte, inArray, isNull, lt, lte, ne, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import {
  projectMembers,
  projects,
  tasks,
  users,
  workspaceMembers,
  workspaces,
  type WorkspaceRole,
} from '../../db/schema.js';
import { badRequest, forbidden, notFound } from '../../lib/errors.js';
import { requireWorkspaceRole, visibleProjectIds } from '../access/access.service.js';
import { logActivity } from '../activity/activity.service.js';
import { publish, rooms } from '../../realtime/bus.js';

const slugify = (name: string) =>
  `${
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'workspace'
  }-${randomBytes(3).toString('hex')}`;

export async function createWorkspace(userId: string, name: string) {
  return db.transaction(async (tx) => {
    const [ws] = await tx
      .insert(workspaces)
      .values({ name, slug: slugify(name), ownerId: userId })
      .returning();
    await tx.insert(workspaceMembers).values({ workspaceId: ws!.id, userId, role: 'OWNER' });
    await logActivity(tx, {
      workspaceId: ws!.id,
      actorId: userId,
      entityType: 'workspace',
      entityId: ws!.id,
      action: 'created',
      metadata: { name },
    });
    return { ...ws!, role: 'OWNER' as const };
  });
}

const memberCount = sql<number>`(SELECT count(*)::int FROM ${workspaceMembers} wm WHERE wm.workspace_id = ${workspaces.id})`;

export async function listWorkspaces(userId: string) {
  return db
    .select({
      id: workspaces.id,
      name: workspaces.name,
      slug: workspaces.slug,
      plan: workspaces.plan,
      role: workspaceMembers.role,
      memberCount,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(and(eq(workspaceMembers.userId, userId), isNull(workspaces.archivedAt)))
    .orderBy(asc(workspaceMembers.joinedAt));
}

export async function getWorkspace(userId: string, workspaceId: string) {
  const m = await requireWorkspaceRole(userId, workspaceId);
  const [ws] = await db
    .select({
      id: workspaces.id,
      name: workspaces.name,
      slug: workspaces.slug,
      plan: workspaces.plan,
      ownerId: workspaces.ownerId,
      createdAt: workspaces.createdAt,
      memberCount,
      projectCount: sql<number>`(SELECT count(*)::int FROM ${projects} p WHERE p.workspace_id = ${workspaces.id} AND p.archived_at IS NULL)`,
    })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  return { ...ws!, role: m.role };
}

export async function updateWorkspace(userId: string, workspaceId: string, name: string) {
  await requireWorkspaceRole(userId, workspaceId, 'OWNER');
  const [ws] = await db
    .update(workspaces)
    .set({ name })
    .where(eq(workspaces.id, workspaceId))
    .returning();
  await logActivity(db, {
    workspaceId,
    actorId: userId,
    entityType: 'workspace',
    entityId: workspaceId,
    action: 'renamed',
    metadata: { name },
  });
  return ws!;
}

export async function archiveWorkspace(userId: string, workspaceId: string) {
  await requireWorkspaceRole(userId, workspaceId, 'OWNER');
  await db.update(workspaces).set({ archivedAt: new Date() }).where(eq(workspaces.id, workspaceId));
}

export async function listMembers(userId: string, workspaceId: string) {
  await requireWorkspaceRole(userId, workspaceId);
  const rows = await db
    .select({
      role: workspaceMembers.role,
      joinedAt: workspaceMembers.joinedAt,
      user: { id: users.id, name: users.name, email: users.email, avatarUrl: users.avatarUrl },
    })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(eq(workspaceMembers.workspaceId, workspaceId))
    .orderBy(asc(workspaceMembers.joinedAt));
  const rank = { OWNER: 0, MANAGER: 1, MEMBER: 2 };
  return rows.sort((a, b) => rank[a.role] - rank[b.role]);
}

async function findMember(workspaceId: string, userId: string) {
  return db.query.workspaceMembers.findFirst({
    where: and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
  });
}
async function ownerCount(workspaceId: string) {
  const [r] = await db
    .select({ n: count() })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.role, 'OWNER')));
  return r!.n;
}

export async function updateMemberRole(
  actorId: string,
  workspaceId: string,
  targetUserId: string,
  role: WorkspaceRole,
) {
  await requireWorkspaceRole(actorId, workspaceId, 'OWNER');
  const target = await findMember(workspaceId, targetUserId);
  if (!target) throw notFound('Member');
  if (target.role === 'OWNER' && role !== 'OWNER' && (await ownerCount(workspaceId)) <= 1) {
    throw badRequest('A workspace needs at least one owner');
  }
  const [updated] = await db
    .update(workspaceMembers)
    .set({ role })
    .where(eq(workspaceMembers.id, target.id))
    .returning();
  await logActivity(db, {
    workspaceId,
    actorId,
    entityType: 'member',
    entityId: targetUserId,
    action: 'role_changed',
    metadata: { from: target.role, to: role },
  });
  publish([rooms.workspace(workspaceId)], 'member.changed', { workspaceId });
  return updated!;
}

export async function removeMember(actorId: string, workspaceId: string, targetUserId: string) {
  const self = actorId === targetUserId;
  await requireWorkspaceRole(actorId, workspaceId, self ? 'MEMBER' : 'OWNER');
  const target = await findMember(workspaceId, targetUserId);
  if (!target) throw notFound('Member');
  if (target.role === 'OWNER' && (await ownerCount(workspaceId)) <= 1)
    throw forbidden('The last owner cannot leave or be removed');
  await db.transaction(async (tx) => {
    const wsProjects = tx
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.workspaceId, workspaceId));
    await tx
      .delete(projectMembers)
      .where(
        and(eq(projectMembers.userId, targetUserId), inArray(projectMembers.projectId, wsProjects)),
      );
    await tx
      .update(tasks)
      .set({ assigneeId: null })
      .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.assigneeId, targetUserId)));
    await tx.delete(workspaceMembers).where(eq(workspaceMembers.id, target.id));
    await logActivity(tx, {
      workspaceId,
      actorId,
      entityType: 'member',
      entityId: targetUserId,
      action: self ? 'left' : 'removed',
    });
  });
  publish([rooms.workspace(workspaceId)], 'member.changed', { workspaceId });
}

export async function dashboard(userId: string, workspaceId: string) {
  const projectIds = await visibleProjectIds(userId, workspaceId);
  const empty = {
    stats: { open: 0, overdue: 0, doneThisWeek: 0 },
    myTasks: [],
    overdue: [],
    dueSoon: [],
    recentProjects: [],
  };
  if (!projectIds.length) return empty;
  const now = new Date();
  const weekAhead = new Date(now.getTime() + 7 * 86400000);
  const mine = and(
    inArray(tasks.projectId, projectIds),
    eq(tasks.assigneeId, userId),
    isNull(tasks.archivedAt),
    ne(tasks.status, 'DONE'),
  );
  const withProject = {
    project: { columns: { id: true, key: true, name: true, color: true } },
  } as const;
  const [myTasks, overdue, dueSoon, [open], [overdueN], [doneWeek], recent] = await Promise.all([
    db.query.tasks.findMany({
      where: mine,
      orderBy: [sql`${tasks.dueAt} asc nulls last`, desc(tasks.updatedAt)],
      limit: 10,
      with: withProject,
    }),
    db.query.tasks.findMany({
      where: and(mine, lt(tasks.dueAt, now)),
      orderBy: asc(tasks.dueAt),
      limit: 10,
      with: withProject,
    }),
    db.query.tasks.findMany({
      where: and(mine, gte(tasks.dueAt, now), lte(tasks.dueAt, weekAhead)),
      orderBy: asc(tasks.dueAt),
      limit: 10,
      with: withProject,
    }),
    db.select({ n: count() }).from(tasks).where(mine),
    db
      .select({ n: count() })
      .from(tasks)
      .where(and(mine, lt(tasks.dueAt, now))),
    db
      .select({ n: count() })
      .from(tasks)
      .where(
        and(
          inArray(tasks.projectId, projectIds),
          eq(tasks.assigneeId, userId),
          eq(tasks.status, 'DONE'),
          gte(tasks.completedAt, new Date(now.getTime() - 7 * 86400000)),
        ),
      ),
    db.query.projects.findMany({
      where: inArray(projects.id, projectIds),
      orderBy: desc(projects.updatedAt),
      limit: 6,
      columns: {
        id: true,
        key: true,
        name: true,
        color: true,
        status: true,
        dueAt: true,
        updatedAt: true,
      },
    }),
  ]);
  const counts = await db
    .select({
      projectId: tasks.projectId,
      total: count(),
      done: sql<number>`count(*) filter (where ${tasks.status} = 'DONE')::int`,
    })
    .from(tasks)
    .where(
      and(
        inArray(
          tasks.projectId,
          recent.map((p) => p.id).concat(['00000000-0000-0000-0000-000000000000']),
        ),
        isNull(tasks.archivedAt),
      ),
    )
    .groupBy(tasks.projectId);
  const recentProjects = recent.map((p) => {
    const c = counts.find((x) => x.projectId === p.id);
    return { ...p, total: c?.total ?? 0, done: c?.done ?? 0 };
  });
  return {
    stats: { open: open!.n, overdue: overdueN!.n, doneThisWeek: doneWeek!.n },
    myTasks,
    overdue,
    dueSoon,
    recentProjects,
  };
}
