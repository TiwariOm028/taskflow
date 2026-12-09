import { Router } from 'express';
import { asc, eq } from 'drizzle-orm';
import { createLabelSchema } from '@taskflow/shared';
import { route } from '../../lib/route.js';
import { db } from '../../db/client.js';
import { labels } from '../../db/schema.js';
import { notFound } from '../../lib/errors.js';
import { requireWorkspaceRole } from '../access/access.service.js';

export const labelsRouter = Router();
const tag = 'Labels';

route(labelsRouter, 'get', '/workspaces/:workspaceId/labels', {
  summary: 'Workspace labels',
  tag,
  handler: async ({ userId, params }) => {
    await requireWorkspaceRole(userId, params.workspaceId!);
    return db
      .select()
      .from(labels)
      .where(eq(labels.workspaceId, params.workspaceId!))
      .orderBy(asc(labels.name));
  },
});
route(labelsRouter, 'post', '/workspaces/:workspaceId/labels', {
  summary: 'Create a label',
  tag,
  body: createLabelSchema,
  handler: async ({ userId, params, body }) => {
    await requireWorkspaceRole(userId, params.workspaceId!);
    const [label] = await db
      .insert(labels)
      .values({ ...body, workspaceId: params.workspaceId! })
      .returning();
    return label;
  },
});
route(labelsRouter, 'delete', '/labels/:labelId', {
  summary: 'Delete a label (manager+)',
  tag,
  status: 204,
  handler: async ({ userId, params }) => {
    const label = await db.query.labels.findFirst({ where: eq(labels.id, params.labelId!) });
    if (!label) throw notFound('Label');
    await requireWorkspaceRole(userId, label.workspaceId, 'MANAGER');
    await db.delete(labels).where(eq(labels.id, label.id));
  },
});
