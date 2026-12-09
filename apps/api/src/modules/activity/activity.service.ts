import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import { db, userSummaryColumns, type DbOrTx } from '../../db/client.js';
import { activityLogs } from '../../db/schema.js';
import {
  requireProjectAccess,
  requireTaskAccess,
  visibleProjectIds,
} from '../access/access.service.js';

export interface ActivityInput {
  workspaceId: string;
  projectId?: string | null;
  taskId?: string | null;
  actorId: string;
  entityType:
    | 'workspace'
    | 'project'
    | 'task'
    | 'comment'
    | 'member'
    | 'invitation'
    | 'attachment'
    | 'subtask';
  entityId: string;
  action: string;
  metadata?: Record<string, unknown>;
}

export const logActivity = (tx: DbOrTx, a: ActivityInput) =>
  tx.insert(activityLogs).values({ ...a, metadata: a.metadata ?? {} });

const withActor = { actor: { columns: userSummaryColumns } } as const;

export async function workspaceActivity(userId: string, workspaceId: string, limit = 30) {
  const projectIds = await visibleProjectIds(userId, workspaceId);
  return db.query.activityLogs.findMany({
    where: and(
      eq(activityLogs.workspaceId, workspaceId),
      or(
        isNull(activityLogs.projectId),
        projectIds.length ? inArray(activityLogs.projectId, projectIds) : undefined,
      ),
    ),
    orderBy: desc(activityLogs.createdAt),
    limit,
    with: { ...withActor, project: { columns: { id: true, name: true, key: true } } },
  });
}

export async function projectActivity(userId: string, projectId: string, limit = 30) {
  await requireProjectAccess(userId, projectId);
  return db.query.activityLogs.findMany({
    where: eq(activityLogs.projectId, projectId),
    orderBy: desc(activityLogs.createdAt),
    limit,
    with: withActor,
  });
}

export async function taskActivity(userId: string, taskId: string) {
  await requireTaskAccess(userId, taskId);
  return db.query.activityLogs.findMany({
    where: eq(activityLogs.taskId, taskId),
    orderBy: desc(activityLogs.createdAt),
    limit: 100,
    with: withActor,
  });
}
