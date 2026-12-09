import { and, eq, exists, isNull, or } from 'drizzle-orm';
import { ROLE_RANK } from '@taskflow/shared';
import { db } from '../../db/client.js';
import {
  projectMembers,
  projects,
  tasks,
  workspaceMembers,
  workspaces,
  type Project,
  type ProjectRoleT,
  type WorkspaceRole,
} from '../../db/schema.js';
import { forbidden, notFound } from '../../lib/errors.js';

/**
 * Central authorization. Every service calls one of these before touching tenant data.
 * Non-members get 404 (not 403) so resource existence is never leaked across tenants.
 */

export async function getMembership(userId: string, workspaceId: string) {
  const [row] = await db
    .select({ role: workspaceMembers.role, workspaceId: workspaceMembers.workspaceId })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(
      and(
        eq(workspaceMembers.userId, userId),
        eq(workspaceMembers.workspaceId, workspaceId),
        isNull(workspaces.archivedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function requireWorkspaceRole(
  userId: string,
  workspaceId: string,
  minRole: WorkspaceRole = 'MEMBER',
) {
  const m = await getMembership(userId, workspaceId);
  if (!m) throw notFound('Workspace');
  if (ROLE_RANK[m.role] < ROLE_RANK[minRole]) throw forbidden();
  return m;
}

export interface ProjectAccess {
  project: Project;
  workspaceRole: WorkspaceRole;
  projectRole: ProjectRoleT | null;
  canManage: boolean;
}

export function computeProjectAccess(
  project: Pick<Project, 'visibility'>,
  workspaceRole: WorkspaceRole,
  projectRole: ProjectRoleT | null,
) {
  const isOwner = workspaceRole === 'OWNER';
  return {
    canView: isOwner || project.visibility === 'WORKSPACE' || projectRole !== null,
    canManage: isOwner || projectRole === 'MANAGER',
  };
}

async function projectRoleOf(userId: string, projectId: string) {
  const [pm] = await db
    .select({ role: projectMembers.role })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .limit(1);
  return pm?.role ?? null;
}

export async function requireProjectAccess(
  userId: string,
  projectId: string,
  level: 'view' | 'manage' = 'view',
  opts: { allowArchived?: boolean } = {},
): Promise<ProjectAccess> {
  const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
  if (!project || (project.archivedAt && !opts.allowArchived)) throw notFound('Project');
  const membership = await getMembership(userId, project.workspaceId);
  if (!membership) throw notFound('Project');
  const projectRole = await projectRoleOf(userId, projectId);
  const { canView, canManage } = computeProjectAccess(project, membership.role, projectRole);
  if (!canView) throw notFound('Project');
  if (level === 'manage' && !canManage) throw forbidden('Only project managers can do that');
  return { project, workspaceRole: membership.role, projectRole, canManage };
}

export async function requireTaskAccess(userId: string, taskId: string) {
  const task = await db.query.tasks.findFirst({
    where: eq(tasks.id, taskId),
    columns: { id: true, projectId: true, reporterId: true },
  });
  if (!task) throw notFound('Task');
  try {
    return { ...(await requireProjectAccess(userId, task.projectId)), task };
  } catch {
    throw notFound('Task');
  }
}

/** A user being assigned/added must be a workspace member who can see the project. */
export async function assertAssignable(userId: string, project: Project) {
  const membership = await getMembership(userId, project.workspaceId);
  if (!membership) throw notFound('Assignee');
  const { canView } = computeProjectAccess(
    project,
    membership.role,
    await projectRoleOf(userId, project.id),
  );
  if (!canView) throw notFound('Assignee');
}

/** SQL condition: project is visible to user (callers must already have verified workspace membership). */
export function projectVisibleTo(userId: string, role: WorkspaceRole) {
  if (role === 'OWNER') return undefined;
  return or(
    eq(projects.visibility, 'WORKSPACE'),
    exists(
      db
        .select({ one: projectMembers.id })
        .from(projectMembers)
        .where(and(eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, userId))),
    ),
  );
}

export async function visibleProjectIds(userId: string, workspaceId: string) {
  const m = await requireWorkspaceRole(userId, workspaceId);
  const rows = await db
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        eq(projects.workspaceId, workspaceId),
        isNull(projects.archivedAt),
        projectVisibleTo(userId, m.role),
      ),
    );
  return rows.map((r) => r.id);
}
