import { Router } from 'express';
import { z } from 'zod';
import { paginationQuery } from '@taskflow/shared';
import { route, paged } from '../../lib/route.js';
import * as svc from './notifications.service.js';

export const notificationsRouter = Router();
const tag = 'Notifications';

route(notificationsRouter, 'get', '/notifications', {
  summary: 'List my notifications (newest first)',
  tag,
  query: paginationQuery.extend({ unread: z.enum(['true', 'false']).optional() }),
  handler: async ({ userId, query }) => {
    const r = await svc.listNotifications(userId, { ...query, unread: query.unread === 'true' });
    return paged(r.items, r.nextCursor);
  },
});
route(notificationsRouter, 'get', '/notifications/unread-count', {
  summary: 'Unread notification count',
  tag,
  handler: async ({ userId }) => ({ count: await svc.unreadCount(userId) }),
});
route(notificationsRouter, 'patch', '/notifications/:notificationId/read', {
  summary: 'Mark one notification read',
  tag,
  status: 204,
  handler: ({ userId, params }) => svc.markRead(userId, params.notificationId!),
});
route(notificationsRouter, 'post', '/notifications/read-all', {
  summary: 'Mark all notifications read',
  tag,
  status: 204,
  handler: async ({ userId }) => {
    await svc.markAllRead(userId);
  },
});
