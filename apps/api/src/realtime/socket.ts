import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { verifyAccessToken } from '../middleware/auth.js';
import { requireProjectAccess, requireWorkspaceRole } from '../modules/access/access.service.js';
import { logger } from '../lib/logger.js';
import { rooms, setIo } from './bus.js';

/**
 * Authenticated Socket.IO. Clients may only join rooms they're authorized for:
 *  - user:<id> joined automatically
 *  - workspace:<id> / project:<id> via "subscribe" with server-side permission checks
 */
export function createSocketServer(http: HttpServer) {
  const io = new Server(http, {
    path: '/socket.io',
    cors: { origin: env.WEB_ORIGIN, credentials: true },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (typeof token !== 'string') throw new Error('missing token');
      socket.data.auth = await verifyAccessToken(token);
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const userId: string = socket.data.auth.userId;
    void socket.join(rooms.user(userId));

    socket.on(
      'subscribe',
      async (msg: unknown, ack?: (r: { ok: boolean; error?: string }) => void) => {
        const reply = typeof ack === 'function' ? ack : () => {};
        try {
          const room =
            typeof msg === 'object' && msg && 'room' in msg
              ? String((msg as { room: unknown }).room)
              : '';
          const match = /^(workspace|project):([0-9a-f-]{36})$/.exec(room);
          if (!match) throw new Error('invalid room');
          const [, kind, id] = match;
          if (kind === 'workspace') await requireWorkspaceRole(userId, id!);
          else await requireProjectAccess(userId, id!);
          await socket.join(room);
          reply({ ok: true });
        } catch {
          reply({ ok: false, error: 'forbidden' });
        }
      },
    );

    socket.on('unsubscribe', (msg: unknown) => {
      const room =
        typeof msg === 'object' && msg && 'room' in msg
          ? String((msg as { room: unknown }).room)
          : '';
      if (!room.startsWith('user:')) void socket.leave(room);
    });
  });

  io.engine.on('connection_error', (err) =>
    logger.debug({ err: err.message }, 'socket connection error'),
  );
  setIo(io);
  return io;
}
