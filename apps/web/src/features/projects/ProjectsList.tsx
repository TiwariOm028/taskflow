import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { FolderKanban, Lock, Plus, Search } from 'lucide-react';
import { createProjectSchema } from '@taskflow/shared';
import { api, errorMessage, qs } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useWorkspace } from '@/lib/queries';
import { formatDate, fromDateInput } from '@/lib/format';
import type { Project } from '@/lib/types';
import {
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Input,
  PageHeader,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui';
import { Dialog } from '@/components/dialog';

const COLORS = [
  '#6366f1',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#ec4899',
  '#8b5cf6',
  '#64748b',
];

function CreateProjectDialog({
  workspaceId,
  open,
  onOpenChange,
}: {
  workspaceId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.input<typeof createProjectSchema> & { dueDate?: string }>({
    resolver: zodResolver(createProjectSchema),
    defaultValues: { visibility: 'WORKSPACE', color: COLORS[0] },
  });
  const name = form.watch('name');
  const color = form.watch('color');
  useEffect(() => {
    if (!form.formState.dirtyFields.key && name) {
      const key = name
        .replace(/[^A-Za-z0-9 ]/g, '')
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => w[0])
        .join('')
        .toUpperCase();
      form.setValue(
        'key',
        (key.length >= 2
          ? key
          : name
              .replace(/[^A-Za-z]/g, '')
              .slice(0, 3)
              .toUpperCase()
        ).slice(0, 6),
      );
    }
  }, [name, form]);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="New project"
      description="Projects group related tasks, people and deadlines."
    >
      <form
        className="space-y-4"
        onSubmit={form.handleSubmit(async (v) => {
          setError(null);
          try {
            const p = await api.post<Project>(`/workspaces/${workspaceId}/projects`, {
              ...v,
              dueAt: fromDateInput((v as { dueDate?: string }).dueDate ?? ''),
            });
            void qc.invalidateQueries({ queryKey: ['projects', workspaceId] });
            onOpenChange(false);
            form.reset();
            navigate(`/w/${workspaceId}/projects/${p.id}`);
          } catch (e) {
            setError(errorMessage(e));
          }
        })}
      >
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <div className="grid grid-cols-[1fr_7rem] gap-3">
          <Field label="Name" htmlFor="p-name" error={form.formState.errors.name?.message}>
            <Input id="p-name" autoFocus {...form.register('name')} />
          </Field>
          <Field label="Key" htmlFor="p-key" error={form.formState.errors.key?.message}>
            <Input id="p-key" className="uppercase" maxLength={6} {...form.register('key')} />
          </Field>
        </div>
        <Field label="Description" htmlFor="p-desc">
          <Textarea id="p-desc" rows={3} {...form.register('description')} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Visibility" htmlFor="p-vis">
            <Select id="p-vis" {...form.register('visibility')}>
              <option value="WORKSPACE">Everyone in workspace</option>
              <option value="PRIVATE">Project members only</option>
            </Select>
          </Field>
          <Field label="Target date" htmlFor="p-due">
            <Input id="p-due" type="date" {...form.register('dueDate' as never)} />
          </Field>
        </div>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Color</legend>
          <div className="flex gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Color ${c}`}
                aria-pressed={color === c}
                onClick={() => form.setValue('color', c)}
                className={`size-7 rounded-full ring-offset-2 dark:ring-offset-zinc-900 ${color === c ? 'ring-2 ring-zinc-900 dark:ring-white' : ''}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </fieldset>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" loading={form.formState.isSubmitting}>
            Create project
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function ProjectsListPage() {
  const { workspaceId = '' } = useParams();
  const { user } = useAuth();
  const ws = useWorkspace(workspaceId);
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [sort, setSort] = useState('updatedAt');
  const [archived, setArchived] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(t);
  }, [search]);
  const canCreate = ws.data?.role === 'OWNER' || ws.data?.role === 'MANAGER';
  const createOpen = params.get('new') === '1' && canCreate;
  const setCreateOpen = (o: boolean) =>
    setParams(
      (p) => {
        if (o) p.set('new', '1');
        else p.delete('new');
        return p;
      },
      { replace: true },
    );

  const q = useInfiniteQuery({
    queryKey: ['projects', workspaceId, debounced, sort, archived],
    queryFn: ({ pageParam }) =>
      api.page<Project>(
        `/workspaces/${workspaceId}/projects${qs({ q: debounced, sort, archived: String(archived), cursor: pageParam, limit: 24 })}`,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.meta.nextCursor ?? undefined,
  });
  const projects = q.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Projects"
        actions={
          canCreate && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" /> New project
            </Button>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
          <Input
            aria-label="Filter projects"
            placeholder="Filter by name…"
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select
          aria-label="Sort projects"
          className="w-44"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="updatedAt">Recently updated</option>
          <option value="name">Name</option>
          <option value="dueAt">Target date</option>
        </Select>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={archived}
            onChange={(e) => setArchived(e.target.checked)}
            className="size-4 rounded accent-brand-600"
          />{' '}
          Show archived
        </label>
      </div>
      {q.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : !projects.length ? (
        <EmptyState
          icon={<FolderKanban className="size-8" />}
          title={debounced || archived ? 'No matching projects' : 'No projects yet'}
          description={
            canCreate
              ? 'Create a project to start planning work with your team.'
              : 'Ask a workspace manager to create a project or add you to one.'
          }
          action={
            canCreate && !debounced && !archived ? (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="size-4" /> Create project
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => {
              const c = p.taskCounts ?? { total: 0, done: 0, overdue: 0 };
              const pct = c.total ? Math.round((c.done / c.total) * 100) : 0;
              return (
                <Link
                  key={p.id}
                  to={`/w/${workspaceId}/projects/${p.id}`}
                  className="card group flex flex-col p-5 transition hover:border-brand-300 hover:shadow-md dark:hover:border-brand-700"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="flex size-8 items-center justify-center rounded-lg text-xs font-bold text-white"
                      style={{ backgroundColor: p.color }}
                    >
                      {p.key.slice(0, 2)}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-semibold group-hover:text-brand-700 dark:group-hover:text-brand-200">
                      {p.name}
                    </span>
                    {p.visibility === 'PRIVATE' && (
                      <Lock className="size-4 text-zinc-400" aria-label="Private" />
                    )}
                  </div>
                  <p className="mt-2 line-clamp-2 min-h-10 text-sm muted">
                    {p.description || 'No description'}
                  </p>
                  <div className="mt-4 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-brand-600"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="mt-3 flex items-center gap-3 text-xs muted">
                    <span>
                      {c.done}/{c.total} done
                    </span>
                    {c.overdue > 0 && (
                      <span className="font-medium text-red-600">{c.overdue} overdue</span>
                    )}
                    {p.dueAt && <span>Due {formatDate(p.dueAt, user?.timezone)}</span>}
                    <span className="ml-auto">
                      <Avatar user={p.owner} size="sm" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
          {q.hasNextPage && (
            <div className="flex justify-center">
              <Button
                variant="secondary"
                loading={q.isFetchingNextPage}
                onClick={() => q.fetchNextPage()}
              >
                Load more
              </Button>
            </div>
          )}
        </>
      )}
      <CreateProjectDialog
        workspaceId={workspaceId}
        open={createOpen}
        onOpenChange={setCreateOpen}
      />
    </div>
  );
}
