import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import clsx from 'clsx';
import { ChevronRight, Lock, Plus } from 'lucide-react';
import { PROJECT_STATUSES, type TaskStatus } from '@taskflow/shared';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useRoom } from '@/lib/realtime';
import { useLabels, useMembers, useProject } from '@/lib/queries';
import { formatDate, fromDateInput, timeAgo, toDateInput } from '@/lib/format';
import type { Activity, ProjectDetail, Task } from '@/lib/types';
import {
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Input,
  PageSkeleton,
  PriorityBadge,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/dialog';
import { Board } from '@/features/tasks/Board';
import { ListView } from '@/features/tasks/ListView';
import { TaskDrawer } from '@/features/tasks/TaskDrawer';
import { CreateTaskDialog } from '@/features/tasks/CreateTaskDialog';
import {
  FilterBar,
  assignableMembers,
  emptyFilters,
  useTasks,
  type TaskFilters,
} from '@/features/tasks/shared';
import { describeActivity } from '@/features/tasks/activity';
import { AnalyticsView } from '@/features/reports/Analytics';

const TABS = ['board', 'list', 'overview', 'settings'] as const;
type Tab = (typeof TABS)[number];

export function ProjectPage() {
  const { workspaceId = '', projectId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const project = useProject(projectId);
  const members = useMembers(workspaceId);
  const labels = useLabels(workspaceId);
  const tab = (TABS.includes(params.get('view') as Tab) ? params.get('view') : 'board') as Tab;
  const [filters, setFilters] = useState<TaskFilters>(emptyFilters);
  const [sort, setSort] = useState('position');
  const [createIn, setCreateIn] = useState<TaskStatus | null>(null);
  useRoom(project.data ? `project:${projectId}` : null);

  const tasks = useTasks(projectId, filters, tab === 'list' ? sort : 'position');
  const assignable = useMemo(
    () => (project.data && members.data ? assignableMembers(project.data, members.data) : []),
    [project.data, members.data],
  );
  const setParam = (k: string, v: string | null) =>
    setParams((p) => {
      if (v) p.set(k, v);
      else p.delete(k);
      return p;
    });
  const openTask = (id: string) => setParam('task', id);

  if (project.isPending) return <PageSkeleton />;
  if (project.isError)
    return <ErrorState error={project.error} onRetry={() => project.refetch()} />;
  const p = project.data;

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col">
      <div className="border-b border-zinc-200 bg-white px-4 pt-4 sm:px-6 dark:border-zinc-800 dark:bg-zinc-900">
        <nav aria-label="Breadcrumb" className="mb-2 flex items-center gap-1 text-xs muted">
          <Link to={`/w/${workspaceId}/projects`} className="hover:underline">
            Projects
          </Link>
          <ChevronRight className="size-3" />
          <span>{p.name}</span>
        </nav>
        <div className="flex flex-wrap items-center gap-3">
          <span
            className="flex size-9 items-center justify-center rounded-lg text-sm font-bold text-white"
            style={{ backgroundColor: p.color }}
          >
            {p.key.slice(0, 2)}
          </span>
          <h1 className="text-xl font-semibold">{p.name}</h1>
          {p.visibility === 'PRIVATE' && (
            <Lock className="size-4 text-zinc-400" aria-label="Private project" />
          )}
          {p.archivedAt && (
            <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
              Archived
            </span>
          )}
          <div className="ml-auto flex items-center gap-2">
            <div className="hidden -space-x-2 sm:flex">
              {p.members.slice(0, 5).map((m) => (
                <Avatar key={m.user.id} user={m.user} size="sm" />
              ))}
            </div>
            {!p.archivedAt && (
              <Button onClick={() => setCreateIn('TODO')}>
                <Plus className="size-4" /> New task
              </Button>
            )}
          </div>
        </div>
        <div role="tablist" aria-label="Project views" className="mt-4 flex gap-5">
          {TABS.map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setParam('view', t === 'board' ? null : t)}
              className={clsx(
                '-mb-px border-b-2 pb-2.5 text-sm font-medium capitalize',
                tab === t
                  ? 'border-brand-600 text-brand-700 dark:text-brand-200'
                  : 'border-transparent muted hover:text-zinc-900 dark:hover:text-white',
              )}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 p-4 sm:p-6">
        {(tab === 'board' || tab === 'list') && p.archivedAt && (
          <EmptyState
            title="This project is archived"
            description="Restore it from the Settings tab to work on its tasks again."
          />
        )}
        {(tab === 'board' || tab === 'list') && !p.archivedAt && (
          <div className="space-y-4">
            <FilterBar
              filters={filters}
              onChange={setFilters}
              members={assignable}
              labels={labels.data ?? []}
            />
            {tasks.isPending ? (
              <div className="flex gap-3">
                {[1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} className="h-72 w-72" />
                ))}
              </div>
            ) : tasks.isError ? (
              <ErrorState error={tasks.error} onRetry={() => tasks.refetch()} />
            ) : tab === 'board' ? (
              <Board
                tasks={tasks.data}
                projectId={projectId}
                projectKey={p.key}
                tz={user?.timezone}
                onOpen={openTask}
                onAdd={(s) => setCreateIn(s)}
              />
            ) : tasks.data.length ? (
              <ListView
                tasks={tasks.data}
                projectKey={p.key}
                tz={user?.timezone}
                sort={sort}
                onSort={setSort}
                onOpen={openTask}
              />
            ) : (
              <EmptyState
                title={
                  Object.values(filters).some(Boolean)
                    ? 'No tasks match these filters'
                    : 'No tasks yet'
                }
                action={
                  <Button onClick={() => setCreateIn('TODO')}>
                    <Plus className="size-4" /> Create task
                  </Button>
                }
              />
            )}
          </div>
        )}
        {tab === 'overview' && <Overview project={p} tz={user?.timezone} onOpen={openTask} />}
        {tab === 'settings' && <ProjectSettings project={p} workspaceId={workspaceId} />}
      </div>

      <CreateTaskDialog
        projectId={projectId}
        open={!!createIn}
        onOpenChange={(o) => !o && setCreateIn(null)}
        initialStatus={createIn ?? 'TODO'}
        members={assignable}
        labels={labels.data ?? []}
      />
      <TaskDrawer
        taskId={params.get('task')}
        onClose={() => setParam('task', null)}
        members={assignable}
        labels={labels.data ?? []}
        projectKey={p.key}
      />
    </div>
  );
}

interface Overview {
  total: number;
  done: number;
  overdue: number;
  completion: number;
  upcoming: (Pick<Task, 'id' | 'number' | 'title' | 'dueAt' | 'priority'> & {
    assignee: Task['assignee'];
  })[];
  recentActivity: Activity[];
}

function Overview({
  project,
  tz,
  onOpen,
}: {
  project: ProjectDetail;
  tz?: string;
  onOpen: (id: string) => void;
}) {
  const q = useQuery({
    queryKey: ['project-overview', project.id],
    queryFn: () => api.get<Overview>(`/projects/${project.id}/overview`),
  });
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {project.description && (
        <p className="max-w-3xl text-sm whitespace-pre-wrap muted">{project.description}</p>
      )}
      {q.data && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="card p-5" aria-labelledby="upcoming">
            <h2 id="upcoming" className="mb-3 font-semibold">
              Upcoming deadlines
            </h2>
            {q.data.upcoming.length ? (
              <ul className="space-y-1">
                {q.data.upcoming.map((t) => (
                  <li key={t.id}>
                    <button
                      onClick={() => onOpen(t.id)}
                      className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                    >
                      <span className="text-xs muted">
                        {project.key}-{t.number}
                      </span>
                      <span className="flex-1 truncate">{t.title}</span>
                      <PriorityBadge priority={t.priority} />
                      <Avatar user={t.assignee} size="sm" />
                      <span className="w-14 text-right text-xs muted">
                        {formatDate(t.dueAt, tz)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm muted">No upcoming deadlines.</p>
            )}
          </section>
          <section className="card p-5" aria-labelledby="recent">
            <h2 id="recent" className="mb-3 font-semibold">
              Recent activity
            </h2>
            <ul className="space-y-3">
              {q.data.recentActivity.map((a) => (
                <li key={a.id} className="flex gap-2 text-sm">
                  <Avatar user={a.actor} size="sm" />
                  <p>
                    <span className="font-medium">{a.actor.name}</span> {describeActivity(a)}{' '}
                    <span className="text-xs muted">· {timeAgo(a.createdAt)}</span>
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
      <AnalyticsView path={`/projects/${project.id}/analytics`} />
    </div>
  );
}

function ProjectSettings({
  project,
  workspaceId,
}: {
  project: ProjectDetail;
  workspaceId: string;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const members = useMembers(workspaceId);
  const [form, setForm] = useState({
    name: project.name,
    description: project.description ?? '',
    status: project.status,
    visibility: project.visibility,
    color: project.color,
    dueAt: toDateInput(project.dueAt),
  });
  const [addUser, setAddUser] = useState('');
  const [addRole, setAddRole] = useState<'MEMBER' | 'MANAGER'>('MEMBER');
  const [confirmArchive, setConfirmArchive] = useState(false);
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['project', project.id] });
    void qc.invalidateQueries({ queryKey: ['projects', workspaceId] });
  };
  const save = useMutation({
    mutationFn: () =>
      api.patch(`/projects/${project.id}`, {
        ...form,
        description: form.description || null,
        dueAt: fromDateInput(form.dueAt),
      }),
    onSuccess: () => {
      toast.success('Project updated');
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const addMember = useMutation({
    mutationFn: () =>
      api.post(`/projects/${project.id}/members`, { userId: addUser, role: addRole }),
    onSuccess: () => {
      setAddUser('');
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const removeMember = useMutation({
    mutationFn: (userId: string) => api.delete(`/projects/${project.id}/members/${userId}`),
    onSuccess: invalidate,
    onError: (e) => toast.error(errorMessage(e)),
  });
  const archive = useMutation({
    mutationFn: () =>
      project.archivedAt
        ? api.post(`/projects/${project.id}/restore`)
        : api.delete(`/projects/${project.id}`),
    onSuccess: () => {
      invalidate();
      setConfirmArchive(false);
      if (!project.archivedAt) navigate(`/w/${workspaceId}/projects`);
      else toast.success('Project restored');
    },
  });

  if (!project.canManage) {
    return (
      <EmptyState
        title="Read-only"
        description="Only project managers and workspace owners can change project settings."
      />
    );
  }
  const memberIds = new Set(project.members.map((m) => m.user.id));
  const candidates = members.data?.filter((m) => !memberIds.has(m.user.id)) ?? [];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">Details</h2>
        <Field label="Name" htmlFor="ps-name">
          <Input
            id="ps-name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </Field>
        <Field label="Description" htmlFor="ps-desc">
          <Textarea
            id="ps-desc"
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Status" htmlFor="ps-status">
            <Select
              id="ps-status"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as typeof form.status })}
            >
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace('_', ' ').toLowerCase()}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Visibility" htmlFor="ps-vis">
            <Select
              id="ps-vis"
              value={form.visibility}
              onChange={(e) =>
                setForm({ ...form, visibility: e.target.value as typeof form.visibility })
              }
            >
              <option value="WORKSPACE">Workspace</option>
              <option value="PRIVATE">Private</option>
            </Select>
          </Field>
          <Field label="Target date" htmlFor="ps-due">
            <Input
              id="ps-due"
              type="date"
              value={form.dueAt}
              onChange={(e) => setForm({ ...form, dueAt: e.target.value })}
            />
          </Field>
        </div>
        <Field label="Color" htmlFor="ps-color">
          <Input
            id="ps-color"
            type="color"
            className="h-10 w-20 p-1"
            value={form.color}
            onChange={(e) => setForm({ ...form, color: e.target.value })}
          />
        </Field>
        <Button
          onClick={() => save.mutate()}
          loading={save.isPending}
          disabled={form.name.trim().length < 2}
        >
          Save changes
        </Button>
      </section>
      <section className="card p-5">
        <h2 className="font-semibold">Project members</h2>
        <p className="mt-1 text-sm muted">
          {project.visibility === 'PRIVATE'
            ? 'Only these people (and workspace owners) can see this project.'
            : 'Everyone in the workspace can see this project. Managers here can edit settings.'}
        </p>
        <ul className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800">
          {project.members.map((m) => (
            <li key={m.user.id} className="flex items-center gap-3 py-2 text-sm">
              <Avatar user={m.user} size="sm" />
              <span className="flex-1">{m.user.name}</span>
              <span className="text-xs capitalize muted">{m.role.toLowerCase()}</span>
              <Button size="sm" variant="ghost" onClick={() => removeMember.mutate(m.user.id)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
        {candidates.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Select
              aria-label="Workspace member to add"
              className="h-9 flex-1"
              value={addUser}
              onChange={(e) => setAddUser(e.target.value)}
            >
              <option value="">Add a workspace member…</option>
              {candidates.map((m) => (
                <option key={m.user.id} value={m.user.id}>
                  {m.user.name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Project role"
              className="h-9 w-32"
              value={addRole}
              onChange={(e) => setAddRole(e.target.value as 'MEMBER' | 'MANAGER')}
            >
              <option value="MEMBER">Member</option>
              <option value="MANAGER">Manager</option>
            </Select>
            <Button
              size="sm"
              className="h-9"
              disabled={!addUser}
              loading={addMember.isPending}
              onClick={() => addMember.mutate()}
            >
              Add
            </Button>
          </div>
        )}
      </section>
      <section className="card border-amber-200 p-5 dark:border-amber-900">
        <h2 className="font-semibold">
          {project.archivedAt ? 'Restore project' : 'Archive project'}
        </h2>
        <p className="mt-1 text-sm muted">
          {project.archivedAt
            ? 'Make this project active again.'
            : 'Archived projects are hidden from lists and reports. You can restore them later.'}
        </p>
        <Button
          variant="secondary"
          className="mt-3"
          onClick={() => (project.archivedAt ? archive.mutate() : setConfirmArchive(true))}
          loading={archive.isPending}
        >
          {project.archivedAt ? 'Restore' : 'Archive project'}
        </Button>
      </section>
      <ConfirmDialog
        open={confirmArchive}
        onOpenChange={setConfirmArchive}
        title={`Archive ${project.name}?`}
        description="It will disappear from project lists, the dashboard and reports until restored."
        confirmLabel="Archive"
        loading={archive.isPending}
        onConfirm={() => archive.mutate()}
      />
    </div>
  );
}
