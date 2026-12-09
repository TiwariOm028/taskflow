import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type { Label, Member, ProjectDetail, Workspace, WorkspaceListItem } from './types';

export const useWorkspaces = () =>
  useQuery({
    queryKey: ['workspaces'],
    queryFn: () => api.get<WorkspaceListItem[]>('/workspaces'),
  });
export const useWorkspace = (id: string) =>
  useQuery({ queryKey: ['workspace', id], queryFn: () => api.get<Workspace>(`/workspaces/${id}`) });
export const useMembers = (id: string) =>
  useQuery({
    queryKey: ['members', id],
    queryFn: () => api.get<Member[]>(`/workspaces/${id}/members`),
  });
export const useLabels = (id: string) =>
  useQuery({
    queryKey: ['labels', id],
    queryFn: () => api.get<Label[]>(`/workspaces/${id}/labels`),
  });
export const useProject = (id: string) =>
  useQuery({ queryKey: ['project', id], queryFn: () => api.get<ProjectDetail>(`/projects/${id}`) });
