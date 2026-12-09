import { asc, eq } from 'drizzle-orm';
import { extractMentionIds } from '@taskflow/shared';
import { db, userSummaryColumns } from '../../db/client.js';
import { comments, tasks } from '../../db/schema.js';
import { forbidden, notFound } from '../../lib/errors.js';
import { assertAssignable, requireTaskAccess } from '../access/access.service.js';
import { logActivity } from '../activity/activity.service.js';
import { notify } from '../notifications/notifications.service.js';
import { publish, rooms } from '../../realtime/bus.js';

const withAuthor = { author: { columns: userSummaryColumns } } as const;
const loadComment = (id: string) =>
  db.query.comments.findFirst({ where: eq(comments.id, id), with: withAuthor });

export async function listComments(userId: string, taskId: string) {
  await requireTaskAccess(userId, taskId);
  const rows = await db.query.comments.findMany({
    where: eq(comments.taskId, taskId),
    orderBy: asc(comments.createdAt),
    limit: 500,
    with: withAuthor,
  });
  return rows.map((c) => (c.deletedAt ? { ...c, body: '' } : c));
}

export async function createComment(userId: string, taskId: string, body: string) {
  const { project } = await requireTaskAccess(userId, taskId);
  const task = (await db.query.tasks.findFirst({
    where: eq(tasks.id, taskId),
    columns: { number: true, title: true },
  }))!;
  // Only notify mentioned users who can actually see this project.
  const mentioned: string[] = [];
  for (const id of extractMentionIds(body)) {
    try {
      await assertAssignable(id, project);
      mentioned.push(id);
    } catch {
      /* ignore mentions of people without access */
    }
  }
  const id = await db.transaction(async (tx) => {
    const [c] = await tx
      .insert(comments)
      .values({ taskId, authorId: userId, body })
      .returning({ id: comments.id });
    await logActivity(tx, {
      workspaceId: project.workspaceId,
      projectId: project.id,
      taskId,
      actorId: userId,
      entityType: 'comment',
      entityId: c!.id,
      action: 'commented',
    });
    return c!.id;
  });
  const comment = (await loadComment(id))!;
  if (mentioned.length) {
    await notify({
      userIds: mentioned,
      actorId: userId,
      type: 'MENTIONED',
      workspaceId: project.workspaceId,
      payload: {
        title: `${comment.author.name} mentioned you on ${project.key}-${task.number}: ${task.title}`,
        link: `/w/${project.workspaceId}/projects/${project.id}?task=${taskId}`,
        taskId,
      },
      dedupKey: `mention:${id}`,
    });
  }
  publish([rooms.project(project.id)], 'comment.created', {
    projectId: project.id,
    taskId,
    actorId: userId,
  });
  return comment;
}

async function commentContext(userId: string, commentId: string) {
  const c = await db.query.comments.findFirst({ where: eq(comments.id, commentId) });
  if (!c || c.deletedAt) throw notFound('Comment');
  const access = await requireTaskAccess(userId, c.taskId).catch(() => {
    throw notFound('Comment');
  });
  return { c, ...access };
}

export async function updateComment(userId: string, commentId: string, body: string) {
  const { c, project } = await commentContext(userId, commentId);
  if (c.authorId !== userId) throw forbidden('You can only edit your own comments');
  await db.update(comments).set({ body }).where(eq(comments.id, commentId));
  publish([rooms.project(project.id)], 'comment.created', {
    projectId: project.id,
    taskId: c.taskId,
    actorId: userId,
  });
  return (await loadComment(commentId))!;
}

export async function deleteComment(userId: string, commentId: string) {
  const { c, canManage, project } = await commentContext(userId, commentId);
  if (c.authorId !== userId && !canManage) throw forbidden('You can only delete your own comments');
  await db.update(comments).set({ deletedAt: new Date() }).where(eq(comments.id, commentId));
  publish([rooms.project(project.id)], 'comment.created', {
    projectId: project.id,
    taskId: c.taskId,
    actorId: userId,
  });
}
