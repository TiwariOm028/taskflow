import { z } from 'zod';

// ---------- Enums ----------
export const WORKSPACE_ROLES = ['OWNER', 'MANAGER', 'MEMBER'] as const;
export const PROJECT_ROLES = ['MANAGER', 'MEMBER'] as const;
export const TASK_STATUSES = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'] as const;
export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export const PROJECT_STATUSES = ['ACTIVE', 'ON_HOLD', 'COMPLETED'] as const;
export const PROJECT_VISIBILITIES = ['WORKSPACE', 'PRIVATE'] as const;
export const NOTIFICATION_TYPES = [
  'TASK_ASSIGNED',
  'MENTIONED',
  'INVITATION_RECEIVED',
  'TASK_DUE_SOON',
  'TASK_STATUS_CHANGED',
  'PROJECT_MEMBERSHIP',
] as const;

export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];
export type ProjectRole = (typeof PROJECT_ROLES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export type ProjectVisibility = (typeof PROJECT_VISIBILITIES)[number];
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  BACKLOG: 'Backlog',
  TODO: 'To Do',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  DONE: 'Done',
};
export const TASK_PRIORITY_LABEL: Record<TaskPriority, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  URGENT: 'Urgent',
};
export const ROLE_RANK: Record<WorkspaceRole, number> = { MEMBER: 1, MANAGER: 2, OWNER: 3 };

// ---------- Primitives ----------
export const id = z.string().uuid();
const email = z.string().trim().toLowerCase().email().max(254);
const password = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Include a letter')
  .regex(/[0-9]/, 'Include a number');
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex color like #6366f1');
const isoDate = z.string().datetime({ offset: true });
const nullableDate = isoDate.nullable();
const timezone = z
  .string()
  .min(1)
  .max(64)
  .refine(
    (tz) => {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    },
    { message: 'Unknown timezone' },
  );

export const paginationQuery = z.object({
  cursor: id.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

// ---------- Auth ----------
export const registerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email,
  password,
});
export const loginSchema = z.object({ email, password: z.string().min(1).max(128) });
export const tokenSchema = z.object({ token: z.string().min(20).max(200) });
export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({ token: z.string().min(20).max(200), password });
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: password,
});

export const notificationPrefsSchema = z.object({
  email: z.record(z.enum(NOTIFICATION_TYPES), z.boolean()).optional(),
  inApp: z.record(z.enum(NOTIFICATION_TYPES), z.boolean()).optional(),
});
export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    avatarUrl: z.string().url().max(500).nullable(),
    timezone,
    notificationPrefs: notificationPrefsSchema,
  })
  .partial();

// ---------- Workspaces ----------
export const createWorkspaceSchema = z.object({ name: z.string().trim().min(2).max(80) });
export const updateWorkspaceSchema = z.object({ name: z.string().trim().min(2).max(80) });
export const updateMemberSchema = z.object({ role: z.enum(WORKSPACE_ROLES) });
export const createInvitationSchema = z.object({
  email,
  role: z.enum(['MANAGER', 'MEMBER']).default('MEMBER'),
});

// ---------- Projects ----------
export const createProjectSchema = z.object({
  name: z.string().trim().min(2).max(120),
  key: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{1,5}$/, '2–6 letters/digits, starting with a letter'),
  description: z.string().max(5000).optional(),
  visibility: z.enum(PROJECT_VISIBILITIES).default('WORKSPACE'),
  color: hexColor.default('#6366f1'),
  startAt: nullableDate.optional(),
  dueAt: nullableDate.optional(),
});
export const updateProjectSchema = createProjectSchema
  .omit({ key: true })
  .extend({ status: z.enum(PROJECT_STATUSES), description: z.string().max(5000).nullable() })
  .partial();
export const listProjectsQuery = paginationQuery.extend({
  q: z.string().trim().max(100).optional(),
  archived: z.enum(['true', 'false']).default('false'),
  sort: z.enum(['updatedAt', 'name', 'dueAt']).default('updatedAt'),
});
export const addProjectMemberSchema = z.object({
  userId: id,
  role: z.enum(PROJECT_ROLES).default('MEMBER'),
});

// ---------- Tasks ----------
export const createTaskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(20000).optional(),
  status: z.enum(TASK_STATUSES).default('TODO'),
  priority: z.enum(TASK_PRIORITIES).default('MEDIUM'),
  assigneeId: id.nullable().optional(),
  startAt: nullableDate.optional(),
  dueAt: nullableDate.optional(),
  estimate: z.number().int().min(0).max(1000).nullable().optional(),
  labelIds: z.array(id).max(20).optional(),
});
export const updateTaskSchema = createTaskSchema
  .extend({ description: z.string().max(20000).nullable(), archived: z.boolean() })
  .partial();
export const moveTaskSchema = z.object({
  status: z.enum(TASK_STATUSES),
  /** Task the moved task should be placed directly after (null = top of column). */
  afterTaskId: id.nullable(),
});
const csvEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .string()
    .transform((s) => s.split(',').filter(Boolean))
    .pipe(z.array(z.enum(values)).max(values.length));
export const listTasksQuery = z.object({
  status: csvEnum(TASK_STATUSES).optional(),
  priority: csvEnum(TASK_PRIORITIES).optional(),
  assigneeId: z.union([id, z.literal('unassigned'), z.literal('me')]).optional(),
  labelId: id.optional(),
  q: z.string().trim().max(100).optional(),
  dueBefore: isoDate.optional(),
  dueAfter: isoDate.optional(),
  sort: z.enum(['position', 'dueAt', 'priority', 'createdAt', 'updatedAt']).default('position'),
  limit: z.coerce.number().int().min(1).max(500).default(500),
});

export const createSubtaskSchema = z.object({ title: z.string().trim().min(1).max(200) });
export const updateSubtaskSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    done: z.boolean(),
    assigneeId: id.nullable(),
  })
  .partial();

export const createLabelSchema = z.object({
  name: z.string().trim().min(1).max(40),
  color: hexColor,
});

export const createCommentSchema = z.object({ body: z.string().trim().min(1).max(10000) });

// ---------- Reports ----------
export const dateRangeQuery = z.object({ from: isoDate.optional(), to: isoDate.optional() });
export const calendarQuery = z.object({ from: isoDate, to: isoDate, projectId: id.optional() });

// ---------- Inferred types ----------
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateProjectInput = z.input<typeof createProjectSchema>;
export type UpdateProjectInput = z.input<typeof updateProjectSchema>;
export type CreateTaskInput = z.input<typeof createTaskSchema>;
export type UpdateTaskInput = z.input<typeof updateTaskSchema>;
export type MoveTaskInput = z.infer<typeof moveTaskSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

/** Extract @mentions of the form @[Name](uuid) used by the comment composer. */
export function extractMentionIds(body: string): string[] {
  const ids = new Set<string>();
  for (const m of body.matchAll(/@\[[^\]]{1,100}\]\(([0-9a-f-]{36})\)/g)) if (m[1]) ids.add(m[1]);
  return [...ids];
}
