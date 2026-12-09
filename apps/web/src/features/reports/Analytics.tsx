import { useState } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Info } from 'lucide-react';
import { TASK_PRIORITY_LABEL, TASK_STATUS_LABEL } from '@taskflow/shared';
import { api, qs } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import type { Analytics } from '@/lib/types';
import {
  Avatar,
  EmptyState,
  ErrorState,
  PageHeader,
  PageSkeleton,
  Select,
  statusDot,
} from '@/components/ui';

const RANGES = { '4w': 28, '8w': 56, '12w': 84, '26w': 182 } as const;

function Bar({
  label,
  value,
  max,
  color = 'bg-brand-600',
}: {
  label: string;
  value: number;
  max: number;
  color?: string;
}) {
  const pct = max ? (value / max) * 100 : 0;
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-28 shrink-0 truncate">{label}</span>
      <div
        className="h-2.5 flex-1 rounded-full bg-zinc-100 dark:bg-zinc-800"
        role="img"
        aria-label={`${label}: ${value}`}
      >
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-8 text-right tabular-nums">{value}</span>
    </div>
  );
}

export function AnalyticsView({ path, title }: { path: string; title?: string }) {
  const { user } = useAuth();
  const [range, setRange] = useState<keyof typeof RANGES>('8w');
  const from = new Date(Date.now() - RANGES[range] * 86400000).toISOString();
  const q = useQuery({
    queryKey: ['analytics', path, range],
    queryFn: () => api.get<Analytics>(`${path}${qs({ from })}`),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {title ? (
          <PageHeader
            title={title}
            description="Server-computed metrics across projects you can see."
          />
        ) : (
          <span />
        )}
        <label className="flex items-center gap-2 text-sm">
          <span className="muted">Trend range</span>
          <Select
            className="h-9 w-44"
            value={range}
            onChange={(e) => setRange(e.target.value as keyof typeof RANGES)}
          >
            <option value="4w">Last 4 weeks</option>
            <option value="8w">Last 8 weeks</option>
            <option value="12w">Last 12 weeks</option>
            <option value="26w">Last 6 months</option>
          </Select>
        </label>
      </div>
      {q.isPending ? (
        <PageSkeleton />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.data.total === 0 ? (
        <EmptyState title="No tasks yet" description="Metrics appear once tasks are created." />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-4">
            {[
              ['Total tasks', q.data.total, 'Non-archived tasks in scope'],
              ['Completion', `${q.data.completion}%`, 'Done ÷ total'],
              ['Done', q.data.done, 'Tasks in the Done column'],
              ['Overdue', q.data.overdue, 'Not done and past due date'],
            ].map(([label, value, def]) => (
              <div key={label as string} className="card p-5">
                <p className="flex items-center gap-1 text-sm muted">
                  {label}
                  <span title={def as string}>
                    <Info className="size-3.5" aria-label={def as string} />
                  </span>
                </p>
                <p className="mt-2 text-3xl font-semibold tabular-nums">{value}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="card space-y-3 p-5" aria-labelledby="by-status">
              <h2 id="by-status" className="font-semibold">
                By status
              </h2>
              {q.data.byStatus.map((s) => (
                <Bar
                  key={s.status}
                  label={TASK_STATUS_LABEL[s.status]}
                  value={s.count}
                  max={q.data.total}
                  color={statusDot[s.status]}
                />
              ))}
            </section>
            <section className="card space-y-3 p-5" aria-labelledby="by-priority">
              <h2 id="by-priority" className="font-semibold">
                By priority
              </h2>
              {q.data.byPriority.map((p) => (
                <Bar
                  key={p.priority}
                  label={TASK_PRIORITY_LABEL[p.priority]}
                  value={p.count}
                  max={q.data.total}
                />
              ))}
            </section>
            <section className="card p-5" aria-labelledby="workload">
              <h2 id="workload" className="font-semibold">
                Workload
              </h2>
              <p className="mb-3 text-xs muted">Open tasks per assignee (overdue in red).</p>
              {q.data.workload.length ? (
                <ul className="space-y-3">
                  {q.data.workload.map((w) => {
                    const max = Math.max(...q.data.workload.map((x) => x.open));
                    return (
                      <li key={w.user?.id ?? 'none'} className="flex items-center gap-3 text-sm">
                        <Avatar user={w.user} size="sm" />
                        <span className="w-28 truncate">{w.user?.name ?? 'Unassigned'}</span>
                        <div
                          className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"
                          role="img"
                          aria-label={`${w.user?.name ?? 'Unassigned'}: ${w.open} open, ${w.overdue} overdue`}
                        >
                          <div
                            className="h-full bg-red-500"
                            style={{ width: `${(w.overdue / max) * 100}%` }}
                          />
                          <div
                            className="h-full bg-brand-600"
                            style={{ width: `${((w.open - w.overdue) / max) * 100}%` }}
                          />
                        </div>
                        <span className="w-8 text-right tabular-nums">{w.open}</span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm muted">No open tasks.</p>
              )}
            </section>
            <section className="card p-5" aria-labelledby="trend">
              <h2 id="trend" className="font-semibold">
                Weekly trend
              </h2>
              <p className="mb-3 text-xs muted">
                <span className="mr-1 inline-block size-2 rounded-sm bg-zinc-300 dark:bg-zinc-600" />
                created <span className="mr-1 ml-3 inline-block size-2 rounded-sm bg-emerald-500" />
                completed
              </p>
              <div
                className="flex h-40 items-end gap-1.5"
                role="img"
                aria-label="Tasks created and completed per week"
              >
                {q.data.trend.map((w) => {
                  const max = Math.max(1, ...q.data.trend.flatMap((x) => [x.created, x.completed]));
                  return (
                    <div
                      key={w.week}
                      className="flex flex-1 flex-col items-center gap-1"
                      title={`Week of ${formatDate(w.week, user?.timezone)}: ${w.created} created, ${w.completed} completed`}
                    >
                      <div className="flex h-32 w-full items-end justify-center gap-0.5">
                        <div
                          className="w-1/2 rounded-t bg-zinc-300 dark:bg-zinc-600"
                          style={{ height: `${(w.created / max) * 100}%` }}
                        />
                        <div
                          className="w-1/2 rounded-t bg-emerald-500"
                          style={{ height: `${(w.completed / max) * 100}%` }}
                        />
                      </div>
                      <span className="text-[10px] muted">
                        {formatDate(w.week, user?.timezone, { day: 'numeric', month: 'numeric' })}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export function ReportsPage() {
  const { workspaceId = '' } = useParams();
  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <AnalyticsView path={`/workspaces/${workspaceId}/reports`} title="Reports" />
    </div>
  );
}
