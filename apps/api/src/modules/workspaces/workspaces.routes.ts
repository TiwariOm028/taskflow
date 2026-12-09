import { Router } from 'express';
import { z } from 'zod';
import { createWorkspaceSchema, updateMemberSchema, updateWorkspaceSchema } from '@taskflow/shared';
import { route } from '../../lib/route.js';
import * as svc from './workspaces.service.js';
import { workspaceActivity } from '../activity/activity.service.js';

export const workspacesRouter = Router();
const tag = 'Workspaces';

route(workspacesRouter, 'get', '/workspaces', {
  summary: 'Workspaces I belong to',
  tag,
  handler: ({ userId }) => svc.listWorkspaces(userId),
});
route(workspacesRouter, 'post', '/workspaces', {
  summary: 'Create a workspace (you become owner)',
  tag,
  body: createWorkspaceSchema,
  handler: ({ userId, body }) => svc.createWorkspace(userId, body.name),
});
route(workspacesRouter, 'get', '/workspaces/:workspaceId', {
  summary: 'Workspace details and my role',
  tag,
  handler: ({ userId, params }) => svc.getWorkspace(userId, params.workspaceId!),
});
route(workspacesRouter, 'patch', '/workspaces/:workspaceId', {
  summary: 'Rename workspace (owner)',
  tag,
  body: updateWorkspaceSchema,
  handler: ({ userId, params, body }) =>
    svc.updateWorkspace(userId, params.workspaceId!, body.name),
});
route(workspacesRouter, 'delete', '/workspaces/:workspaceId', {
  summary: 'Archive workspace (owner)',
  tag,
  status: 204,
  handler: ({ userId, params }) => svc.archiveWorkspace(userId, params.workspaceId!),
});
route(workspacesRouter, 'get', '/workspaces/:workspaceId/members', {
  summary: 'List members',
  tag,
  handler: ({ userId, params }) => svc.listMembers(userId, params.workspaceId!),
});
route(workspacesRouter, 'patch', '/workspaces/:workspaceId/members/:userId', {
  summary: 'Change a member role (owner)',
  tag,
  body: updateMemberSchema,
  handler: ({ userId, params, body }) =>
    svc.updateMemberRole(userId, params.workspaceId!, params.userId!, body.role),
});
route(workspacesRouter, 'delete', '/workspaces/:workspaceId/members/:userId', {
  summary: 'Remove a member (owner) or leave (self)',
  tag,
  status: 204,
  handler: ({ userId, params }) => svc.removeMember(userId, params.workspaceId!, params.userId!),
});
route(workspacesRouter, 'get', '/workspaces/:workspaceId/activity', {
  summary: 'Recent workspace activity (projects you can see)',
  tag,
  query: z.object({ limit: z.coerce.number().int().min(1).max(100).default(30) }),
  handler: ({ userId, params, query }) =>
    workspaceActivity(userId, params.workspaceId!, query.limit),
});
route(workspacesRouter, 'get', '/workspaces/:workspaceId/dashboard', {
  summary: 'Personal dashboard: my tasks, overdue, due soon, recent projects',
  tag,
  handler: ({ userId, params }) => svc.dashboard(userId, params.workspaceId!),
});
