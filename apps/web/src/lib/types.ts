import type {
  ProjectStatus,
  ProjectVisibility,
  TaskPriority,
  TaskStatus,
  WorkspaceRole,
} from '@taskflow/shared';

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}
export interface Me extends UserSummary {
  timezone: string;
  emailVerified: boolean;
  notificationPrefs: { inApp?: Record<string, boolean>; email?: Record<string, boolean> };
  createdAt: string;
}
export interface WorkspaceListItem {
  id: string;
  name: string;
  slug: string;
  plan: string;
  role: WorkspaceRole;
  memberCount: number;
}
export interface Workspace extends WorkspaceListItem {
  ownerId: string;
  projectCount: number;
  createdAt: string;
}
export interface Member {
  role: WorkspaceRole;
  joinedAt: string;
  user: UserSummary;
}
export interface Label {
  id: string;
  name: string;
  color: string;
  workspaceId: string;
}
export interface Project {
  id: string;
  workspaceId: string;
  key: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  visibility: ProjectVisibility;
  color: string;
  ownerId: string;
  startAt: string | null;
  dueAt: string | null;
  archivedAt: string | null;
  updatedAt: string;
  owner?: UserSummary;
  taskCounts?: { total: number; done: number; overdue: number };
}
export interface ProjectDetail extends Project {
  members: { role: 'MANAGER' | 'MEMBER'; addedAt: string; user: UserSummary }[];
  canManage: boolean;
  myRole: 'MANAGER' | 'MEMBER' | null;
  workspaceRole: WorkspaceRole;
}
export interface Task {
  id: string;
  projectId: string;
  workspaceId: string;
  number: number;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId: string | null;
  reporterId: string;
  startAt: string | null;
  dueAt: string | null;
  estimate: number | null;
  position: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  assignee: UserSummary | null;
  labels: Label[];
  subtasks: { done: boolean }[];
  commentCount: number;
  attachmentCount: number;
}
export interface Subtask {
  id: string;
  title: string;
  done: boolean;
  assigneeId: string | null;
}
export interface TaskDetail extends Omit<Task, 'subtasks'> {
  reporter: UserSummary;
  subtasks: Subtask[];
  project: { id: string; key: string; name: string; color: string; workspaceId: string };
  canDelete: boolean;
}
export interface Comment {
  id: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  author: UserSummary;
}
export interface Attachment {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  uploadedBy: UserSummary;
}
export interface Activity {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  taskId: string | null;
  projectId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  actor: UserSummary;
  project?: { id: string; name: string; key: string } | null;
}
export interface Notification {
  id: string;
  type: string;
  payload: { title: string; link?: string };
  readAt: string | null;
  createdAt: string;
}
export interface Analytics {
  range: { from: string; to: string };
  total: number;
  done: number;
  overdue: number;
  completion: number;
  byStatus: { status: TaskStatus; count: number }[];
  byPriority: { priority: TaskPriority; count: number }[];
  workload: { user: UserSummary | null; open: number; overdue: number }[];
  trend: { week: string; created: number; completed: number }[];
}
