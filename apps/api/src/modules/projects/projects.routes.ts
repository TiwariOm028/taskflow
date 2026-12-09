import { Router } from 'express';
import { z } from 'zod';
import {
  addProjectMemberSchema,
  calendarQuery,
  createProjectSchema,
  dateRangeQuery,
  listProjectsQuery,
  updateProjectSchema,
} from '@taskflow/shared';
import { route, paged } from '../../lib/route.js';
import * as svc from './projects.service.js';
import * as reports from '../reports/reports.service.js';
import { projectActivity } from '../activity/activity.service.js';

export const projectsRouter = Router();
const tag = 'Projects';

route(projectsRouter, 'get', '/workspaces/:workspaceId/projects', {
  summary: 'List projects visible to me (search, sort, cursor pagination)',
  tag,
  query: listProjectsQuery,
  handler: async ({ userId, params, query }) => {
    const r = await svc.listProjects(userId, params.workspaceId!, query);
    return paged(r.items, r.nextCursor);
  },
});
route(projectsRouter, 'post', '/workspaces/:workspaceId/projects', {
  summary: 'Create a project (workspace manager+)',
  tag,
  body: createProjectSchema,
  handler: ({ userId, params, body }) => svc.createProject(userId, params.workspaceId!, body),
});
route(projectsRouter, 'get', '/projects/:projectId', {
  summary: 'Project details, members and my permissions',
  tag,
  handler: ({ userId, params }) => svc.getProject(userId, params.projectId!),
});
route(projectsRouter, 'patch', '/projects/:projectId', {
  summary: 'Update project (project manager)',
  tag,
  body: updateProjectSchema,
  handler: ({ userId, params, body }) => svc.updateProject(userId, params.projectId!, body),
});
route(projectsRouter, 'delete', '/projects/:projectId', {
  summary: 'Archive project (project manager)',
  tag,
  status: 204,
  handler: ({ userId, params }) => svc.setArchived(userId, params.projectId!, true),
});
route(projectsRouter, 'post', '/projects/:projectId/restore', {
  summary: 'Restore an archived project',
  tag,
  status: 204,
  handler: ({ userId, params }) => svc.setArchived(userId, params.projectId!, false),
});
route(projectsRouter, 'get', '/projects/:projectId/members', {
  summary: 'Project members',
  tag,
  handler: ({ userId, params }) => svc.listProjectMembers(userId, params.projectId!),
});
route(projectsRouter, 'post', '/projects/:projectId/members', {
  summary: 'Add or update a project member (project manager)',
  tag,
  body: addProjectMemberSchema,
  handler: ({ userId, params, body }) =>
    svc.addProjectMember(userId, params.projectId!, body.userId, body.role),
});
route(projectsRouter, 'delete', '/projects/:projectId/members/:userId', {
  summary: 'Remove a project member (project manager, or self)',
  tag,
  status: 204,
  handler: ({ userId, params }) =>
    svc.removeProjectMember(userId, params.projectId!, params.userId!),
});
route(projectsRouter, 'get', '/projects/:projectId/overview', {
  summary: 'Totals, completion, overdue, upcoming deadlines, recent activity',
  tag,
  handler: ({ userId, params }) => svc.projectOverview(userId, params.projectId!),
});
route(projectsRouter, 'get', '/projects/:projectId/activity', {
  summary: 'Project activity feed',
  tag,
  query: z.object({ limit: z.coerce.number().int().min(1).max(100).default(30) }),
  handler: ({ userId, params, query }) => projectActivity(userId, params.projectId!, query.limit),
});
route(projectsRouter, 'get', '/projects/:projectId/analytics', {
  summary: 'Project analytics (server-side aggregation)',
  tag: 'Reports',
  query: dateRangeQuery,
  handler: ({ userId, params, query }) =>
    reports.projectAnalytics(userId, params.projectId!, query.from, query.to),
});
route(projectsRouter, 'get', '/workspaces/:workspaceId/reports', {
  summary: 'Workspace-wide analytics across projects visible to me',
  tag: 'Reports',
  query: dateRangeQuery,
  handler: ({ userId, params, query }) =>
    reports.workspaceReport(userId, params.workspaceId!, query.from, query.to),
});
route(projectsRouter, 'get', '/workspaces/:workspaceId/calendar', {
  summary: 'Tasks with due dates in a range',
  tag: 'Reports',
  query: calendarQuery,
  handler: ({ userId, params, query }) =>
    reports.calendar(userId, params.workspaceId!, query.from, query.to, query.projectId),
});
