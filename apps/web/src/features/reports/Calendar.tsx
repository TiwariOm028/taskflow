import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import clsx from 'clsx';
import {
  addDays,
  addMonths,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { api, qs } from '@/lib/api';
import type { Task } from '@/lib/types';
import { Button, ErrorState, IconButton, PageHeader, statusDot } from '@/components/ui';

type CalTask = Pick<Task, 'id' | 'number' | 'title' | 'status' | 'priority' | 'dueAt'> & {
  project: { id: string; key: string; color: string };
};

export function CalendarPage() {
  const { workspaceId = '' } = useParams();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const gridStart = startOfWeek(startOfMonth(month), { weekStartsOn: 1 });
  const gridEnd = endOfWeek(endOfMonth(month), { weekStartsOn: 1 });
  const q = useQuery({
    queryKey: ['calendar', workspaceId, month.toISOString()],
    queryFn: () =>
      api.get<CalTask[]>(
        `/workspaces/${workspaceId}/calendar${qs({ from: gridStart.toISOString(), to: addDays(gridEnd, 1).toISOString() })}`,
      ),
  });
  const days = useMemo(() => {
    const out: Date[] = [];
    for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) out.push(d);
    return out;
  }, [gridStart.getTime(), gridEnd.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps
  const today = new Date();

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      <PageHeader
        title="Calendar"
        description="Tasks by due date across projects you can see."
        actions={
          <>
            <IconButton label="Previous month" onClick={() => setMonth((m) => addMonths(m, -1))}>
              <ChevronLeft className="size-4" />
            </IconButton>
            <span className="w-36 text-center font-medium" aria-live="polite">
              {format(month, 'MMMM yyyy')}
            </span>
            <IconButton label="Next month" onClick={() => setMonth((m) => addMonths(m, 1))}>
              <ChevronRight className="size-4" />
            </IconButton>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setMonth(startOfMonth(new Date()))}
            >
              Today
            </Button>
          </>
        }
      />
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <div className="card overflow-hidden">
          <div className="grid grid-cols-7 border-b border-zinc-200 text-xs font-medium muted dark:border-zinc-800">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d} className="px-2 py-2">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d) => {
              const items = (q.data ?? []).filter(
                (t) => t.dueAt && isSameDay(new Date(t.dueAt), d),
              );
              return (
                <div
                  key={d.toISOString()}
                  className={clsx(
                    'min-h-24 border-r border-b border-zinc-100 p-1.5 dark:border-zinc-800',
                    !isSameMonth(d, month) && 'bg-zinc-50/70 dark:bg-zinc-900/40',
                  )}
                >
                  <span
                    className={clsx(
                      'inline-flex size-6 items-center justify-center rounded-full text-xs',
                      isSameDay(d, today)
                        ? 'bg-brand-600 font-semibold text-white'
                        : isSameMonth(d, month)
                          ? ''
                          : 'muted',
                    )}
                  >
                    {format(d, 'd')}
                  </span>
                  <ul className="mt-1 space-y-1">
                    {items.slice(0, 3).map((t) => (
                      <li key={t.id}>
                        <Link
                          to={`/w/${workspaceId}/projects/${t.project.id}?task=${t.id}`}
                          className="flex items-center gap-1 truncate rounded px-1 py-0.5 text-[11px] hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          title={t.title}
                        >
                          <span
                            className={clsx('size-1.5 shrink-0 rounded-full', statusDot[t.status])}
                          />
                          <span
                            className={clsx(
                              'truncate',
                              t.status === 'DONE' && 'line-through muted',
                            )}
                          >
                            {t.title}
                          </span>
                        </Link>
                      </li>
                    ))}
                    {items.length > 3 && (
                      <li className="px-1 text-[11px] muted">+{items.length - 3} more</li>
                    )}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
