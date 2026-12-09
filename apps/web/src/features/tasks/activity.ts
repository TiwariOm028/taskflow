import { TASK_STATUS_LABEL, type TaskStatus } from '@taskflow/shared';
import type { Activity } from '@/lib/types';

const fieldNames: Record<string, string> = {
  assigneeId: 'assignee',
  dueAt: 'due date',
  startAt: 'start date',
};

export function describeActivity(a: Activity): string {
  const m = a.metadata as Record<string, unknown>;
  switch (`${a.entityType}.${a.action}`) {
    case 'task.created':
      return `created ${m.key ?? 'a task'} “${m.title}”`;
    case 'task.deleted':
      return `deleted ${m.key} “${m.title}”`;
    case 'task.updated': {
      const changes = (m.changes ?? {}) as Record<string, { to: unknown }>;
      if (changes.status)
        return `moved a task to ${TASK_STATUS_LABEL[changes.status.to as TaskStatus]}`;
      if (changes.archived) return changes.archived.to ? 'archived a task' : 'restored a task';
      return `updated ${Object.keys(changes)
        .map((k) => fieldNames[k] ?? k)
        .join(', ')}`;
    }
    case 'comment.commented':
      return 'commented on a task';
    case 'attachment.attached':
      return `attached ${m.name}`;
    case 'project.created':
      return `created project “${m.name}”`;
    case 'project.updated':
      return 'updated project settings';
    case 'project.archived':
      return 'archived the project';
    case 'project.restored':
      return 'restored the project';
    case 'member.joined':
      return 'joined the workspace';
    case 'member.left':
      return 'left the workspace';
    case 'member.removed':
      return 'removed a member';
    case 'member.role_changed':
      return `changed a role to ${String(m.to).toLowerCase()}`;
    case 'member.project_member_set':
      return 'updated project membership';
    case 'member.project_member_removed':
      return 'removed a project member';
    case 'invitation.invited':
      return `invited ${m.email}`;
    case 'workspace.created':
      return 'created the workspace';
    case 'workspace.renamed':
      return `renamed the workspace to “${m.name}”`;
    default:
      return `${a.action.replace(/_/g, ' ')} ${a.entityType}`;
  }
}
