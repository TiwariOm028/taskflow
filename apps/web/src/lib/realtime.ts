import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { getAccessToken, refreshSession } from './api';
import { useAuth } from './auth';

let socket: Socket | null = null;

function getSocket() {
  if (!socket) {
    socket = io(import.meta.env.VITE_API_URL || undefined, {
      path: '/socket.io',
      transports: ['websocket'],
      auth: (cb) => cb({ token: getAccessToken() }),
    });
    socket.on('connect_error', async (err) => {
      // Access token probably expired: refresh, and socket.io will retry with the new one.
      if (err.message === 'unauthorized') await refreshSession();
    });
  }
  return socket;
}

/** Connects while signed in and turns server events into query invalidations. */
export function useRealtime() {
  const { status } = useAuth();
  const qc = useQueryClient();
  useEffect(() => {
    if (status !== 'authenticated') {
      socket?.disconnect();
      socket = null;
      return;
    }
    const s = getSocket();
    const onTask = (e: { projectId: string; taskId: string }) => {
      void qc.invalidateQueries({ queryKey: ['tasks', e.projectId] });
      void qc.invalidateQueries({ queryKey: ['task', e.taskId] });
      void qc.invalidateQueries({ queryKey: ['project-overview', e.projectId] });
    };
    const onComment = (e: { taskId: string }) => {
      void qc.invalidateQueries({ queryKey: ['comments', e.taskId] });
      void qc.invalidateQueries({ queryKey: ['task', e.taskId] });
    };
    const onNotification = () => void qc.invalidateQueries({ queryKey: ['notifications'] });
    const onProject = (e: { projectId: string }) =>
      void qc.invalidateQueries({ queryKey: ['project', e.projectId] });
    const onMember = (e: { workspaceId: string }) => {
      void qc.invalidateQueries({ queryKey: ['members', e.workspaceId] });
      void qc.invalidateQueries({ queryKey: ['workspace', e.workspaceId] });
      void qc.invalidateQueries({ queryKey: ['invitations', e.workspaceId] });
    };
    s.on('task.created', onTask).on('task.updated', onTask).on('task.deleted', onTask);
    s.on('comment.created', onComment)
      .on('notification.created', onNotification)
      .on('project.updated', onProject)
      .on('member.changed', onMember);
    // After reconnect, refetch everything that's on screen: persisted state is the source of truth.
    s.io.on('reconnect', () => void qc.invalidateQueries());
    return () => {
      s.off('task.created', onTask).off('task.updated', onTask).off('task.deleted', onTask);
      s.off('comment.created', onComment)
        .off('notification.created', onNotification)
        .off('project.updated', onProject)
        .off('member.changed', onMember);
    };
  }, [status, qc]);
}

/** Subscribe to a workspace/project room while the component is mounted. */
export function useRoom(room: string | null) {
  const { status } = useAuth();
  useEffect(() => {
    if (!room || status !== 'authenticated') return;
    const s = getSocket();
    const join = () => s.emit('subscribe', { room }, () => undefined);
    join();
    s.on('connect', join);
    return () => {
      s.off('connect', join);
      s.emit('unsubscribe', { room });
    };
  }, [room, status]);
}
