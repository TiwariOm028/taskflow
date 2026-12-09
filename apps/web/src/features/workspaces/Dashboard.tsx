import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, CircleDot, FolderKanban } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, isOverdue, timeAgo } from '@/lib/format';
import type { Activity, Task } from '@/lib/types';
import {
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  PageHeader,
  PageSkeleton,
  PriorityBadge,
} from '@/components/ui';
import { describeActivity } from '@/features/tasks/activity';

type DashTask = Task & { project: { id: string; key: string; name: string; color: string } };
interface Dashboard {
  stats: { open: number; overdue: number; doneThisWeek: number };
  myTasks: DashTask[];
  overdue: DashTask[];
  dueSoon: DashTask[];
  recentProjects: {
    id: string;
    key: string;
    name: string;
    color: string;
    total: number;
    done: number;
    dueAt: string | null;
  }[];
}

function TaskRow({ t, ws, tz }: { t: DashTask; ws: string; tz?: string }) {
  return (
    <li>
      <Link
        to={`/w/${ws}/projects/${t.project.id}?task=${t.id}`}
        className="flex items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
      >
        <span
          className="size-2 shrink-0 rounded-full"
          style={{ backgroundColor: t.project.color }}
          aria-hidden
        />
        <span className="w-16 shrink-0 text-xs muted">
          {t.project.key}-{t.number}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm">{t.title}</span>
        <PriorityBadge priority={t.priority} />
        {t.dueAt && (
          <span
            className={clsx(
              'w-16 text-right text-xs',
              isOverdue(t.dueAt, t.status) ? 'font-medium text-red-600' : 'muted',
            )}
          >
            {formatDate(t.dueAt, tz)}
          </span>
        )}
      </Link>
    </li>
  );
}

export function DashboardPage() {
  const { workspaceId = '' } = useParams();
  const { user } = useAuth();
  const dash = useQuery({
    queryKey: ['dashboard', workspaceId],
    queryFn: () => api.get<Dashboard>(`/workspaces/${workspaceId}/dashboard`),
  });
  const activity = useQuery({
    queryKey: ['ws-activity', workspaceId],
    queryFn: () => api.get<Activity[]>(`/workspaces/${workspaceId}/activity?limit=15`),
  });
  if (dash.isPending) return <PageSkeleton />;
  if (dash.isError) return <ErrorState error={dash.error} onRetry={() => dash.refetch()} />;
  const d = dash.data;
  const hour = new Date().getHours();
  const stats = [
    {
      label: 'Open tasks assigned to me',
      value: d.stats.open,
      icon: CircleDot,
      color: 'text-sky-600',
    },
    { label: 'Overdue', value: d.stats.overdue, icon: AlertCircle, color: 'text-red-600' },
    {
      label: 'Completed in the last 7 days',
      value: d.stats.doneThisWeek,
      icon: CheckCircle2,
      color: 'text-emerald-600',
    },
  ];
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title={`Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, ${user?.name.split(' ')[0]}`}
        description="Here's what needs your attention."
      />
      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className="card p-5">
            <s.icon className={clsx('size-5', s.color)} />
            <p className="mt-3 text-3xl font-semibold">{s.value}</p>
            <p className="text-sm muted">{s.label}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card self-start p-4 lg:col-span-2" aria-labelledby="my-tasks">
          <h2 id="my-tasks" className="px-3 pb-2 font-semibold">
            My tasks
          </h2>
          {d.myTasks.length ? (
            <ul>
              {d.myTasks.map((t) => (
                <TaskRow key={t.id} t={t} ws={workspaceId} tz={user?.timezone} />
              ))}
            </ul>
          ) : (
            <EmptyState
              title="Nothing assigned to you"
              description="Tasks assigned to you across all projects show up here."
            />
          )}
          {d.overdue.length > 0 && (
            <>
              <h3 className="mt-4 px-3 pb-1 text-sm font-semibold text-red-600">Overdue</h3>
              <ul>
                {d.overdue.map((t) => (
                  <TaskRow key={t.id} t={t} ws={workspaceId} tz={user?.timezone} />
                ))}
              </ul>
            </>
          )}
          {d.dueSoon.length > 0 && (
            <>
              <h3 className="mt-4 px-3 pb-1 text-sm font-semibold">Due in the next 7 days</h3>
              <ul>
                {d.dueSoon.map((t) => (
                  <TaskRow key={t.id} t={t} ws={workspaceId} tz={user?.timezone} />
                ))}
              </ul>
            </>
          )}
        </section>
        <div className="space-y-6">
          <section className="card p-4" aria-labelledby="recent-projects">
            <div className="flex items-center justify-between px-1 pb-2">
              <h2 id="recent-projects" className="font-semibold">
                Recent projects
              </h2>
              <Link
                to={`/w/${workspaceId}/projects`}
                className="text-sm text-brand-600 hover:underline"
              >
                All
              </Link>
            </div>
            {d.recentProjects.length ? (
              <ul className="space-y-1">
                {d.recentProjects.map((p) => {
                  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
                  return (
                    <li key={p.id}>
                      <Link
                        to={`/w/${workspaceId}/projects/${p.id}`}
                        className="block rounded-lg p-2 hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                      >
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <span
                            className="size-2.5 rounded-sm"
                            style={{ backgroundColor: p.color }}
                          />
                          {p.name}
                          <span className="ml-auto text-xs muted">{pct}%</span>
                        </div>
                        <div
                          className="mt-2 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800"
                          role="progressbar"
                          aria-valuenow={pct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${p.name} completion`}
                        >
                          <div
                            className="h-full rounded-full bg-brand-600"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                icon={<FolderKanban className="size-6" />}
                title="No projects yet"
                action={
                  <Link to={`/w/${workspaceId}/projects?new=1`}>
                    <Button size="sm">Create project</Button>
                  </Link>
                }
              />
            )}
          </section>
          <section className="card p-4" aria-labelledby="activity">
            <h2 id="activity" className="px-1 pb-2 font-semibold">
              Activity
            </h2>
            {activity.data?.length ? (
              <ul className="space-y-3">
                {activity.data.map((a) => (
                  <li key={a.id} className="flex gap-2 text-sm">
                    <Avatar user={a.actor} size="sm" />
                    <p className="min-w-0">
                      <span className="font-medium">{a.actor.name}</span> {describeActivity(a)}
                      {a.project && <span className="muted"> in {a.project.name}</span>}
                      <br />
                      <span className="text-xs muted">{timeAgo(a.createdAt)}</span>
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-1 text-sm muted">No activity yet.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
