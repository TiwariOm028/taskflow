import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Popover from '@radix-ui/react-popover';
import { toast } from 'sonner';
import clsx from 'clsx';
import { Archive, Download, MoreHorizontal, Paperclip, Plus, Tag, Trash2, X } from 'lucide-react';
import * as DM from '@radix-ui/react-dropdown-menu';
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABEL,
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  type UpdateTaskInput,
} from '@taskflow/shared';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatBytes, formatDateTime, fromDateInput, timeAgo, toDateInput } from '@/lib/format';
import type { Activity, Attachment, Comment, Label, TaskDetail, UserSummary } from '@/lib/types';
import {
  Avatar,
  Button,
  ErrorState,
  IconButton,
  Input,
  LabelChip,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui';
import { ConfirmDialog, Sheet, SheetClose } from '@/components/dialog';
import { describeActivity } from './activity';

/** Renders comment text, turning @[Name](id) tokens into mention chips. No HTML injection. */
function CommentBody({ body }: { body: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of body.matchAll(/@\[([^\]]{1,100})\]\(([0-9a-f-]{36})\)/g)) {
    parts.push(body.slice(last, m.index));
    parts.push(
      <span
        key={m.index}
        className="rounded bg-brand-50 px-1 font-medium text-brand-700 dark:bg-brand-600/20 dark:text-brand-200"
      >
        @{m[1]}
      </span>,
    );
    last = m.index! + m[0].length;
  }
  parts.push(body.slice(last));
  return <p className="text-sm whitespace-pre-wrap break-words">{parts}</p>;
}

function MentionComposer({
  members,
  onSubmit,
  pending,
}: {
  members: UserSummary[];
  onSubmit: (body: string) => Promise<void>;
  pending: boolean;
}) {
  const [value, setValue] = useState('');
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  const matches =
    query === null
      ? []
      : members.filter((m) => m.name.toLowerCase().includes(query.toLowerCase())).slice(0, 6);

  const onChange = (v: string) => {
    setValue(v);
    const caret = ref.current?.selectionStart ?? v.length;
    const m = /(?:^|\s)@([\w .-]{0,30})$/.exec(v.slice(0, caret));
    setQuery(m ? m[1]! : null);
    setActive(0);
  };
  const pick = (u: UserSummary) => {
    const caret = ref.current?.selectionStart ?? value.length;
    const before = value.slice(0, caret).replace(/@([\w .-]{0,30})$/, `@[${u.name}](${u.id}) `);
    setValue(before + value.slice(caret));
    setQuery(null);
    ref.current?.focus();
  };
  const submit = async () => {
    if (!value.trim()) return;
    await onSubmit(value.trim());
    setValue('');
  };

  return (
    <div className="relative">
      <Textarea
        ref={ref}
        rows={3}
        aria-label="Write a comment"
        placeholder="Write a comment… use @ to mention a teammate. ⌘/Ctrl+Enter to send."
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (matches.length) {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => (a + 1) % matches.length);
              return;
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => (a - 1 + matches.length) % matches.length);
              return;
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              pick(matches[active]!);
              return;
            }
            if (e.key === 'Escape') {
              setQuery(null);
              return;
            }
          }
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void submit();
          }
        }}
      />
      {matches.length > 0 && (
        <ul
          role="listbox"
          aria-label="Mention suggestions"
          className="card absolute bottom-full z-10 mb-1 w-64 p-1 shadow-lg"
        >
          {matches.map((m, i) => (
            <li key={m.id} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(m);
                }}
                className={clsx(
                  'flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm',
                  i === active && 'bg-zinc-100 dark:bg-zinc-800',
                )}
              >
                <Avatar user={m} size="sm" />
                {m.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex justify-end">
        <Button size="sm" onClick={submit} loading={pending} disabled={!value.trim()}>
          Comment
        </Button>
      </div>
    </div>
  );
}

function LabelPicker({
  workspaceId,
  labels,
  selected,
  onChange,
}: {
  workspaceId: string;
  labels: Label[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const create = useMutation({
    mutationFn: () =>
      api.post<Label>(`/workspaces/${workspaceId}/labels`, {
        name,
        color: ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899'][
          Math.floor(Math.random() * 6)
        ],
      }),
    onSuccess: (l) => {
      setName('');
      void qc.invalidateQueries({ queryKey: ['labels', workspaceId] });
      onChange([...selected, l.id]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button size="sm" variant="ghost">
          <Tag className="size-4" /> Labels
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="card z-50 w-60 p-2 shadow-lg" sideOffset={4} align="start">
          <ul className="max-h-48 overflow-y-auto">
            {labels.map((l) => (
              <li key={l.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800">
                  <input
                    type="checkbox"
                    className="accent-brand-600"
                    checked={selected.includes(l.id)}
                    onChange={(e) =>
                      onChange(
                        e.target.checked ? [...selected, l.id] : selected.filter((x) => x !== l.id),
                      )
                    }
                  />
                  <span className="size-2 rounded-full" style={{ backgroundColor: l.color }} />
                  {l.name}
                </label>
              </li>
            ))}
            {!labels.length && <li className="px-2 py-1 text-sm muted">No labels yet.</li>}
          </ul>
          <form
            className="mt-2 flex gap-1 border-t border-zinc-100 pt-2 dark:border-zinc-800"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) create.mutate();
            }}
          >
            <Input
              aria-label="New label name"
              className="h-8"
              placeholder="New label"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
            />
            <Button size="sm" type="submit" loading={create.isPending} aria-label="Create label">
              <Plus className="size-4" />
            </Button>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] items-center gap-3 py-1.5">
      <span className="text-sm muted">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function TaskDrawer({
  taskId,
  onClose,
  members,
  labels,
  projectKey,
}: {
  taskId: string | null;
  onClose: () => void;
  members: UserSummary[];
  labels: Label[];
  projectKey: string;
}) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [tab, setTab] = useState<'comments' | 'activity'>('comments');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState<string | null>(null);
  const [newSub, setNewSub] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const task = useQuery({
    queryKey: ['task', taskId],
    queryFn: () => api.get<TaskDetail>(`/tasks/${taskId}`),
    enabled: !!taskId,
  });
  const comments = useQuery({
    queryKey: ['comments', taskId],
    queryFn: () => api.get<Comment[]>(`/tasks/${taskId}/comments`),
    enabled: !!taskId,
  });
  const attachments = useQuery({
    queryKey: ['attachments', taskId],
    queryFn: () => api.get<Attachment[]>(`/tasks/${taskId}/attachments`),
    enabled: !!taskId,
  });
  const activity = useQuery({
    queryKey: ['task-activity', taskId],
    queryFn: () => api.get<Activity[]>(`/tasks/${taskId}/activity`),
    enabled: !!taskId && tab === 'activity',
  });
  const t = task.data;
  useEffect(() => {
    if (t) {
      setTitle(t.title);
      setDesc(null);
    }
  }, [t?.id, t?.title]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['task', taskId] });
    void qc.invalidateQueries({ queryKey: ['tasks', t?.projectId] });
    void qc.invalidateQueries({ queryKey: ['task-activity', taskId] });
  };
  const update = useMutation({
    mutationFn: (body: UpdateTaskInput) => api.patch(`/tasks/${taskId}`, body),
    onMutate: async (body) => {
      // Optimistic update of the drawer; rolled back on error.
      await qc.cancelQueries({ queryKey: ['task', taskId] });
      const prev = qc.getQueryData<TaskDetail>(['task', taskId]);
      if (prev) {
        const { labelIds: _l, archived: _a, ...simple } = body;
        qc.setQueryData(['task', taskId], {
          ...prev,
          ...simple,
          assignee:
            body.assigneeId !== undefined
              ? (members.find((m) => m.id === body.assigneeId) ?? null)
              : prev.assignee,
        });
      }
      return { prev };
    },
    onError: (e, _b, ctx) => {
      if (ctx?.prev) qc.setQueryData(['task', taskId], ctx.prev);
      toast.error(errorMessage(e));
    },
    onSettled: refresh,
  });
  const addComment = useMutation({
    mutationFn: (body: string) => api.post(`/tasks/${taskId}/comments`, { body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['comments', taskId] });
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const deleteComment = useMutation({
    mutationFn: (id: string) => api.delete(`/comments/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['comments', taskId] }),
  });
  const subtask = useMutation({
    mutationFn: async (
      op:
        | { kind: 'add'; title: string }
        | { kind: 'toggle'; id: string; done: boolean }
        | { kind: 'delete'; id: string },
    ) => {
      if (op.kind === 'add') return api.post(`/tasks/${taskId}/subtasks`, { title: op.title });
      if (op.kind === 'toggle') return api.patch(`/subtasks/${op.id}`, { done: op.done });
      return api.delete(`/subtasks/${op.id}`);
    },
    onSuccess: refresh,
    onError: (e) => toast.error(errorMessage(e)),
  });
  const upload = useMutation({
    mutationFn: (file: File) => {
      const f = new FormData();
      f.append('file', file);
      return api.upload(`/tasks/${taskId}/attachments`, f);
    },
    onSuccess: () => {
      toast.success('File attached');
      void qc.invalidateQueries({ queryKey: ['attachments', taskId] });
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const removeAttachment = useMutation({
    mutationFn: (id: string) => api.delete(`/attachments/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['attachments', taskId] });
      refresh();
    },
  });
  const del = useMutation({
    mutationFn: () => api.delete(`/tasks/${taskId}`),
    onSuccess: () => {
      toast.success('Task deleted');
      void qc.invalidateQueries({ queryKey: ['tasks', t?.projectId] });
      setConfirmDelete(false);
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <Sheet
      open={!!taskId}
      onOpenChange={(o) => !o && onClose()}
      title={t ? `${projectKey}-${t.number} ${t.title}` : 'Task'}
    >
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-zinc-200 px-4 dark:border-zinc-800">
        <span className="text-sm font-medium muted">{t ? `${projectKey}-${t.number}` : ''}</span>
        <div className="ml-auto flex items-center gap-1">
          {t && (
            <DM.Root>
              <DM.Trigger asChild>
                <IconButton label="More actions">
                  <MoreHorizontal className="size-4" />
                </IconButton>
              </DM.Trigger>
              <DM.Portal>
                <DM.Content align="end" className="card z-[60] min-w-44 p-1 shadow-lg">
                  <DM.Item
                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-zinc-100 dark:data-[highlighted]:bg-zinc-800"
                    onSelect={() => {
                      update.mutate({ archived: true });
                      onClose();
                      toast.success('Task archived');
                    }}
                    disabled={!t.canDelete}
                  >
                    <Archive className="size-4" /> Archive
                  </DM.Item>
                  <DM.Item
                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-red-600 outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-red-50 dark:data-[highlighted]:bg-red-950"
                    disabled={!t.canDelete}
                    onSelect={() => setConfirmDelete(true)}
                  >
                    <Trash2 className="size-4" /> Delete…
                  </DM.Item>
                </DM.Content>
              </DM.Portal>
            </DM.Root>
          )}
          <SheetClose asChild>
            <IconButton label="Close task">
              <X className="size-4" />
            </IconButton>
          </SheetClose>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-5">
        {task.isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-40" />
            <Skeleton className="h-24" />
          </div>
        ) : task.isError ? (
          <ErrorState error={task.error} />
        ) : (
          t && (
            <div className="space-y-6">
              <input
                aria-label="Task title"
                className="w-full rounded-md border border-transparent bg-transparent px-1 text-xl font-semibold hover:border-zinc-200 focus:border-brand-500 focus:outline-none dark:hover:border-zinc-700"
                value={title}
                maxLength={200}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={() =>
                  title.trim() && title !== t.title && update.mutate({ title: title.trim() })
                }
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                <Row label="Status">
                  <Select
                    aria-label="Status"
                    className="h-8 w-44"
                    value={t.status}
                    onChange={(e) =>
                      update.mutate({ status: e.target.value as TaskDetail['status'] })
                    }
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {TASK_STATUS_LABEL[s]}
                      </option>
                    ))}
                  </Select>
                </Row>
                <Row label="Priority">
                  <Select
                    aria-label="Priority"
                    className="h-8 w-44"
                    value={t.priority}
                    onChange={(e) =>
                      update.mutate({ priority: e.target.value as TaskDetail['priority'] })
                    }
                  >
                    {TASK_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {TASK_PRIORITY_LABEL[p]}
                      </option>
                    ))}
                  </Select>
                </Row>
                <Row label="Assignee">
                  <div className="flex items-center gap-2">
                    <Avatar user={t.assignee} size="sm" />
                    <Select
                      aria-label="Assignee"
                      className="h-8 w-48"
                      value={t.assigneeId ?? ''}
                      onChange={(e) => update.mutate({ assigneeId: e.target.value || null })}
                    >
                      <option value="">Unassigned</option>
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                </Row>
                <Row label="Due date">
                  <Input
                    aria-label="Due date"
                    type="date"
                    className="h-8 w-44"
                    value={toDateInput(t.dueAt)}
                    onChange={(e) => update.mutate({ dueAt: fromDateInput(e.target.value) })}
                  />
                </Row>
                <Row label="Estimate">
                  <Input
                    aria-label="Estimate in hours"
                    type="number"
                    min={0}
                    max={1000}
                    className="h-8 w-28"
                    defaultValue={t.estimate ?? ''}
                    placeholder="hours"
                    onBlur={(e) => {
                      const v = e.target.value === '' ? null : Number(e.target.value);
                      if (v !== t.estimate) update.mutate({ estimate: v });
                    }}
                  />
                </Row>
                <Row label="Labels">
                  <div className="flex flex-wrap items-center gap-1">
                    {t.labels.map((l) => (
                      <LabelChip key={l.id} label={l} />
                    ))}
                    <LabelPicker
                      workspaceId={t.workspaceId}
                      labels={labels}
                      selected={t.labels.map((l) => l.id)}
                      onChange={(ids) => update.mutate({ labelIds: ids })}
                    />
                  </div>
                </Row>
                <Row label="Reporter">
                  <span className="flex items-center gap-2 text-sm">
                    <Avatar user={t.reporter} size="sm" />
                    {t.reporter.name}
                  </span>
                </Row>
              </div>

              <section aria-labelledby="desc-h">
                <h3 id="desc-h" className="mb-2 text-sm font-semibold">
                  Description
                </h3>
                {desc === null ? (
                  <button
                    className="w-full rounded-lg border border-transparent p-2 text-left text-sm whitespace-pre-wrap hover:border-zinc-200 dark:hover:border-zinc-700"
                    onClick={() => setDesc(t.description ?? '')}
                  >
                    {t.description || <span className="muted">Add a description…</span>}
                  </button>
                ) : (
                  <div className="space-y-2">
                    <Textarea
                      aria-label="Description"
                      rows={6}
                      value={desc}
                      onChange={(e) => setDesc(e.target.value)}
                      autoFocus
                    />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={() => {
                          update.mutate({ description: desc || null });
                          setDesc(null);
                        }}
                      >
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setDesc(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </section>

              <section aria-labelledby="subtasks-h">
                <h3 id="subtasks-h" className="mb-2 text-sm font-semibold">
                  Subtasks{' '}
                  <span className="font-normal muted">
                    {t.subtasks.filter((s) => s.done).length}/{t.subtasks.length}
                  </span>
                </h3>
                <ul className="space-y-1">
                  {t.subtasks.map((s) => (
                    <li
                      key={s.id}
                      className="group flex items-center gap-2 rounded px-1 py-1 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-brand-600"
                        checked={s.done}
                        aria-label={`Mark “${s.title}” ${s.done ? 'not done' : 'done'}`}
                        onChange={(e) =>
                          subtask.mutate({ kind: 'toggle', id: s.id, done: e.target.checked })
                        }
                      />
                      <span className={clsx('flex-1 text-sm', s.done && 'line-through muted')}>
                        {s.title}
                      </span>
                      <button
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                        aria-label={`Delete subtask ${s.title}`}
                        onClick={() => subtask.mutate({ kind: 'delete', id: s.id })}
                      >
                        <X className="size-4 text-zinc-400" />
                      </button>
                    </li>
                  ))}
                </ul>
                <form
                  className="mt-2 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newSub.trim()) {
                      subtask.mutate({ kind: 'add', title: newSub.trim() });
                      setNewSub('');
                    }
                  }}
                >
                  <Input
                    aria-label="New subtask"
                    className="h-8"
                    placeholder="Add a subtask"
                    value={newSub}
                    onChange={(e) => setNewSub(e.target.value)}
                    maxLength={200}
                  />
                  <Button size="sm" variant="secondary" type="submit">
                    Add
                  </Button>
                </form>
              </section>

              <section aria-labelledby="files-h">
                <div className="mb-2 flex items-center justify-between">
                  <h3 id="files-h" className="text-sm font-semibold">
                    Attachments
                  </h3>
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={upload.isPending}
                    onClick={() => fileRef.current?.click()}
                  >
                    <Paperclip className="size-4" /> Attach file
                  </Button>
                  <input
                    ref={fileRef}
                    type="file"
                    className="hidden"
                    accept="image/*,.pdf,.txt,.csv,.zip,.docx,.xlsx,.pptx"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) upload.mutate(f);
                      e.target.value = '';
                    }}
                  />
                </div>
                {attachments.data?.length ? (
                  <ul className="space-y-1">
                    {attachments.data.map((a) => (
                      <li
                        key={a.id}
                        className="flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800"
                      >
                        <Paperclip className="size-4 text-zinc-400" />
                        <span className="min-w-0 flex-1 truncate">{a.originalName}</span>
                        <span className="text-xs muted">{formatBytes(a.sizeBytes)}</span>
                        <IconButton
                          label={`Download ${a.originalName}`}
                          className="size-7"
                          onClick={() =>
                            api
                              .download(`/attachments/${a.id}/download`, a.originalName)
                              .catch((e) => toast.error(errorMessage(e)))
                          }
                        >
                          <Download className="size-4" />
                        </IconButton>
                        {(a.uploadedBy.id === user?.id || t.canDelete) && (
                          <IconButton
                            label={`Delete ${a.originalName}`}
                            className="size-7"
                            onClick={() => removeAttachment.mutate(a.id)}
                          >
                            <Trash2 className="size-4" />
                          </IconButton>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm muted">
                    No files. Max 10 MB: images, PDF, text, CSV, ZIP, Office.
                  </p>
                )}
              </section>

              <section>
                <div
                  role="tablist"
                  aria-label="Discussion"
                  className="mb-3 flex gap-4 border-b border-zinc-200 dark:border-zinc-800"
                >
                  {(['comments', 'activity'] as const).map((k) => (
                    <button
                      key={k}
                      role="tab"
                      aria-selected={tab === k}
                      onClick={() => setTab(k)}
                      className={clsx(
                        '-mb-px border-b-2 pb-2 text-sm font-medium capitalize',
                        tab === k
                          ? 'border-brand-600 text-brand-700 dark:text-brand-200'
                          : 'border-transparent muted',
                      )}
                    >
                      {k === 'comments'
                        ? `Comments (${comments.data?.filter((c) => !c.deletedAt).length ?? 0})`
                        : 'History'}
                    </button>
                  ))}
                </div>
                {tab === 'comments' ? (
                  <div className="space-y-4">
                    {comments.data?.map((c) => (
                      <div key={c.id} className="flex gap-3">
                        <Avatar user={c.author} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs">
                            <span className="font-medium">{c.author.name}</span>{' '}
                            <span className="muted">
                              {timeAgo(c.createdAt)}
                              {c.updatedAt !== c.createdAt && !c.deletedAt && ' · edited'}
                            </span>
                          </p>
                          {c.deletedAt ? (
                            <p className="text-sm italic muted">Comment deleted</p>
                          ) : (
                            <CommentBody body={c.body} />
                          )}
                        </div>
                        {!c.deletedAt && (c.author.id === user?.id || t.canDelete) && (
                          <IconButton
                            label="Delete comment"
                            className="size-7"
                            onClick={() => deleteComment.mutate(c.id)}
                          >
                            <Trash2 className="size-3.5" />
                          </IconButton>
                        )}
                      </div>
                    ))}
                    <MentionComposer
                      members={members}
                      pending={addComment.isPending}
                      onSubmit={async (b) => {
                        await addComment.mutateAsync(b);
                      }}
                    />
                  </div>
                ) : (
                  <ul className="space-y-3">
                    {activity.data?.map((a) => (
                      <li key={a.id} className="flex gap-2 text-sm">
                        <Avatar user={a.actor} size="sm" />
                        <p>
                          <span className="font-medium">{a.actor.name}</span> {describeActivity(a)}
                          <br />
                          <span className="text-xs muted">
                            {formatDateTime(a.createdAt, user?.timezone)}
                          </span>
                        </p>
                      </li>
                    ))}
                    {activity.isPending && <Skeleton className="h-16" />}
                  </ul>
                )}
              </section>
            </div>
          )
        )}
      </div>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this task?"
        description="The task, its subtasks, comments and attachments will be permanently deleted. This can't be undone."
        confirmLabel="Delete task"
        loading={del.isPending}
        onConfirm={() => del.mutate()}
      />
    </Sheet>
  );
}
