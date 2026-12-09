import { useQuery } from '@tanstack/react-query';
import { MessageSquare, Paperclip, CheckSquare } from 'lucide-react';
import clsx from 'clsx';
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABEL,
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  type TaskPriority,
  type TaskStatus,
} from '@taskflow/shared';
import { api, qs } from '@/lib/api';
import { formatDate, isOverdue } from '@/lib/format';
import type { Label, ProjectDetail, Task } from '@/lib/types';
import { Avatar, Input, LabelChip, PriorityBadge, Select } from '@/components/ui';

export interface TaskFilters {
  q: string;
  assigneeId: string;
  priority: string;
  labelId: string;
}
export const emptyFilters: TaskFilters = { q: '', assigneeId: '', priority: '', labelId: '' };

export function useTasks(projectId: string, filters: TaskFilters, sort = 'position') {
  return useQuery({
    queryKey: ['tasks', projectId, filters, sort],
    queryFn: () =>
      api.get<Task[]>(
        `/projects/${projectId}/tasks${qs({ q: filters.q, assigneeId: filters.assigneeId, priority: filters.priority, labelId: filters.labelId, sort })}`,
      ),
  });
}

/** People who can be assigned in a project: workspace members that can see it. */
export function assignableMembers(
  project: ProjectDetail,
  workspaceMembers: { user: Task['assignee'] & object; role: string }[],
) {
  if (project.visibility === 'WORKSPACE') return workspaceMembers.map((m) => m.user);
  const ids = new Set(project.members.map((m) => m.user.id));
  return workspaceMembers
    .filter((m) => ids.has(m.user.id) || m.role === 'OWNER')
    .map((m) => m.user);
}

export function FilterBar({
  filters,
  onChange,
  members,
  labels,
}: {
  filters: TaskFilters;
  onChange: (f: TaskFilters) => void;
  members: { id: string; name: string }[];
  labels: Label[];
}) {
  const active = Object.values(filters).some(Boolean);
  return (
    <div className="flex flex-wrap items-center gap-2" role="search" aria-label="Filter tasks">
      <Input
        aria-label="Search tasks"
        placeholder="Search tasks…"
        className="h-9 w-48"
        value={filters.q}
        onChange={(e) => onChange({ ...filters, q: e.target.value })}
      />
      <Select
        aria-label="Filter by assignee"
        className="h-9 w-40"
        value={filters.assigneeId}
        onChange={(e) => onChange({ ...filters, assigneeId: e.target.value })}
      >
        <option value="">All assignees</option>
        <option value="me">Assigned to me</option>
        <option value="unassigned">Unassigned</option>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Filter by priority"
        className="h-9 w-36"
        value={filters.priority}
        onChange={(e) => onChange({ ...filters, priority: e.target.value })}
      >
        <option value="">All priorities</option>
        {TASK_PRIORITIES.map((p) => (
          <option key={p} value={p}>
            {TASK_PRIORITY_LABEL[p]}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Filter by label"
        className="h-9 w-36"
        value={filters.labelId}
        onChange={(e) => onChange({ ...filters, labelId: e.target.value })}
      >
        <option value="">All labels</option>
        {labels.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </Select>
      {active && (
        <button
          className="text-sm text-brand-600 hover:underline"
          onClick={() => onChange(emptyFilters)}
        >
          Clear
        </button>
      )}
    </div>
  );
}

export function TaskCardBody({
  task,
  projectKey,
  tz,
}: {
  task: Task;
  projectKey: string;
  tz?: string;
}) {
  const doneSubs = task.subtasks.filter((s) => s.done).length;
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-medium muted">
          {projectKey}-{task.number}
        </span>
        <PriorityBadge priority={task.priority} />
      </div>
      <p
        className={clsx(
          'mt-1 text-sm leading-snug font-medium',
          task.status === 'DONE' && 'muted line-through',
        )}
      >
        {task.title}
      </p>
      {task.labels.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {task.labels.map((l) => (
            <LabelChip key={l.id} label={l} />
          ))}
        </div>
      )}
      <div className="mt-3 flex items-center gap-3 text-xs muted">
        {task.dueAt && (
          <span className={clsx(isOverdue(task.dueAt, task.status) && 'font-medium text-red-600')}>
            {formatDate(task.dueAt, tz)}
          </span>
        )}
        {task.subtasks.length > 0 && (
          <span className="flex items-center gap-1">
            <CheckSquare className="size-3.5" />
            {doneSubs}/{task.subtasks.length}
          </span>
        )}
        {task.commentCount > 0 && (
          <span className="flex items-center gap-1">
            <MessageSquare className="size-3.5" />
            {task.commentCount}
          </span>
        )}
        {task.attachmentCount > 0 && (
          <span className="flex items-center gap-1">
            <Paperclip className="size-3.5" />
            {task.attachmentCount}
          </span>
        )}
        <span className="ml-auto">
          <Avatar user={task.assignee} size="sm" />
        </span>
      </div>
    </>
  );
}

export const statusOptions = TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABEL[s] }));
export type { TaskPriority, TaskStatus };
