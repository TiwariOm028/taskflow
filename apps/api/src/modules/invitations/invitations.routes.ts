import { Router } from 'express';
import { createInvitationSchema } from '@taskflow/shared';
import { route } from '../../lib/route.js';
import { sensitiveLimiter } from '../../middleware/rate-limit.js';
import * as svc from './invitations.service.js';

export const invitationsRouter = Router();
const tag = 'Invitations';

route(invitationsRouter, 'get', '/workspaces/:workspaceId/invitations', {
  summary: 'Pending invitations (manager+)',
  tag,
  handler: ({ userId, params }) => svc.listInvitations(userId, params.workspaceId!),
});
route(invitationsRouter, 'post', '/workspaces/:workspaceId/invitations', {
  summary: 'Invite someone by email (manager+; managers may only invite members)',
  tag,
  body: createInvitationSchema,
  middleware: [sensitiveLimiter],
  handler: ({ userId, params, body }) =>
    svc.createInvitation(userId, params.workspaceId!, body.email, body.role),
});
route(invitationsRouter, 'delete', '/invitations/:invitationId', {
  summary: 'Revoke a pending invitation (manager+)',
  tag,
  status: 204,
  handler: ({ userId, params }) => svc.revokeInvitation(userId, params.invitationId!),
});
route(invitationsRouter, 'get', '/invitations/:token', {
  summary: 'Preview an invitation by token',
  tag,
  auth: false,
  handler: ({ params }) => svc.previewInvitation(params.token!),
});
route(invitationsRouter, 'post', '/invitations/:token/accept', {
  summary: 'Accept an invitation (email must match and be verified; single use)',
  tag,
  status: 200,
  handler: ({ userId, params }) => svc.acceptInvitation(userId, params.token!),
});
route(invitationsRouter, 'post', '/invitations/:token/decline', {
  summary: 'Decline an invitation',
  tag,
  status: 204,
  handler: ({ userId, params }) => svc.declineInvitation(userId, params.token!),
});
