import clsx from 'clsx';
import { ArrowDown } from 'lucide-react';
import { formatDate, isOverdue } from '@/lib/format';
import type { Task } from '@/lib/types';
import { Avatar, LabelChip, PriorityBadge, StatusBadge } from '@/components/ui';

const cols = [
  { key: 'position', label: 'Task' },
  { key: null, label: 'Status' },
  { key: 'priority', label: 'Priority' },
  { key: null, label: 'Assignee' },
  { key: 'dueAt', label: 'Due' },
  { key: null, label: 'Labels' },
] as const;

export function ListView({
  tasks,
  projectKey,
  tz,
  sort,
  onSort,
  onOpen,
}: {
  tasks: Task[];
  projectKey: string;
  tz?: string;
  sort: string;
  onSort: (s: string) => void;
  onOpen: (id: string) => void;
}) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="border-b border-zinc-200 text-left text-xs muted dark:border-zinc-800">
          <tr>
            {cols.map((c) => (
              <th
                key={c.label}
                scope="col"
                className="px-4 py-2.5 font-medium"
                aria-sort={c.key && sort === c.key ? 'ascending' : undefined}
              >
                {c.key ? (
                  <button
                    className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-white"
                    onClick={() => onSort(c.key!)}
                  >
                    {c.label}
                    {sort === c.key && <ArrowDown className="size-3" />}
                  </button>
                ) : (
                  c.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {tasks.map((t) => (
            <tr
              key={t.id}
              className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
              onClick={() => onOpen(t.id)}
            >
              <td className="px-4 py-2.5">
                <button
                  className="text-left"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(t.id);
                  }}
                >
                  <span className="mr-2 text-xs muted">
                    {projectKey}-{t.number}
                  </span>
                  <span
                    className={clsx('font-medium', t.status === 'DONE' && 'line-through muted')}
                  >
                    {t.title}
                  </span>
                </button>
              </td>
              <td className="px-4 py-2.5">
                <StatusBadge status={t.status} />
              </td>
              <td className="px-4 py-2.5">
                <PriorityBadge priority={t.priority} />
              </td>
              <td className="px-4 py-2.5">
                <span className="flex items-center gap-2">
                  <Avatar user={t.assignee} size="sm" />
                  <span className="truncate">
                    {t.assignee?.name ?? <span className="muted">Unassigned</span>}
                  </span>
                </span>
              </td>
              <td
                className={clsx(
                  'px-4 py-2.5 whitespace-nowrap',
                  isOverdue(t.dueAt, t.status) && 'font-medium text-red-600',
                )}
              >
                {formatDate(t.dueAt, tz) || <span className="muted">—</span>}
              </td>
              <td className="px-4 py-2.5">
                <div className="flex flex-wrap gap-1">
                  {t.labels.map((l) => (
                    <LabelChip key={l.id} label={l} />
                  ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
