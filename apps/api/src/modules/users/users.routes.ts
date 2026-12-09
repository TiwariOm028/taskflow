import { Router } from 'express';
import { changePasswordSchema, updateProfileSchema } from '@taskflow/shared';
import { route } from '../../lib/route.js';
import * as svc from './users.service.js';

export const usersRouter = Router();
const tag = 'Users';

route(usersRouter, 'get', '/users/me', {
  summary: 'Current user profile',
  tag,
  handler: ({ userId }) => svc.getMe(userId),
});
route(usersRouter, 'patch', '/users/me', {
  summary: 'Update profile (name, avatar, timezone, notification preferences)',
  tag,
  body: updateProfileSchema,
  handler: ({ userId, body }) => svc.updateMe(userId, body),
});
route(usersRouter, 'post', '/users/me/password', {
  summary: 'Change password (signs out other sessions)',
  tag,
  status: 204,
  body: changePasswordSchema,
  handler: ({ req, userId, body }) =>
    svc.changePassword(userId, req.auth!.sessionId, body.currentPassword, body.newPassword),
});
route(usersRouter, 'get', '/users/me/sessions', {
  summary: 'Active sessions',
  tag,
  handler: ({ req, userId }) => svc.listSessions(userId, req.auth!.sessionId),
});
route(usersRouter, 'delete', '/users/me/sessions/:sessionId', {
  summary: 'Revoke a session',
  tag,
  status: 204,
  handler: ({ userId, params }) => svc.revokeSession(userId, params.sessionId!),
});
