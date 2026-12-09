import type { Server } from 'socket.io';

let io: Server | undefined;
export const setIo = (server: Server) => {
  io = server;
};

export type RealtimeEvent =
  | 'task.created'
  | 'task.updated'
  | 'task.deleted'
  | 'comment.created'
  | 'notification.created'
  | 'project.updated'
  | 'member.changed';

/** Broadcast after the change is committed. Payloads are small hints; clients refetch via REST. */
export function publish(rooms: string[], event: RealtimeEvent, payload: Record<string, unknown>) {
  if (!io || rooms.length === 0) return;
  io.to(rooms).emit(event, payload);
}
export const rooms = {
  user: (id: string) => `user:${id}`,
  workspace: (id: string) => `workspace:${id}`,
  project: (id: string) => `project:${id}`,
};
