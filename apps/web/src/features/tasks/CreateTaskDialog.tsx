import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { toast } from 'sonner';
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABEL,
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  type TaskStatus,
} from '@taskflow/shared';
import { api, errorMessage } from '@/lib/api';
import { fromDateInput } from '@/lib/format';
import type { Label, UserSummary } from '@/lib/types';
import { Button, Field, Input, Select, Textarea } from '@/components/ui';
import { Dialog } from '@/components/dialog';

const schema = z.object({
  title: z.string().trim().min(1, 'Give the task a title').max(200),
  description: z.string().max(20000).optional(),
  status: z.enum(TASK_STATUSES),
  priority: z.enum(TASK_PRIORITIES),
  assigneeId: z.string(),
  dueDate: z.string(),
  labelIds: z.array(z.string()),
});
type Values = z.infer<typeof schema>;

export function CreateTaskDialog({
  projectId,
  open,
  onOpenChange,
  initialStatus,
  members,
  labels,
}: {
  projectId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initialStatus: TaskStatus;
  members: UserSummary[];
  labels: Label[];
}) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      status: initialStatus,
      priority: 'MEDIUM',
      assigneeId: '',
      dueDate: '',
      labelIds: [],
    },
  });
  useEffect(() => {
    if (open)
      form.reset({
        title: '',
        description: '',
        status: initialStatus,
        priority: 'MEDIUM',
        assigneeId: '',
        dueDate: '',
        labelIds: [],
      });
  }, [open, initialStatus, form]);
  const selected = form.watch('labelIds');

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="New task" wide>
      <form
        className="space-y-4"
        onSubmit={form.handleSubmit(async (v) => {
          setError(null);
          try {
            await api.post(`/projects/${projectId}/tasks`, {
              title: v.title,
              description: v.description || undefined,
              status: v.status,
              priority: v.priority,
              assigneeId: v.assigneeId || null,
              dueAt: fromDateInput(v.dueDate),
              labelIds: v.labelIds,
            });
            await qc.invalidateQueries({ queryKey: ['tasks', projectId] });
            toast.success('Task created');
            onOpenChange(false);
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
        <Field label="Title" htmlFor="t-title" error={form.formState.errors.title?.message}>
          <Input id="t-title" autoFocus {...form.register('title')} />
        </Field>
        <Field label="Description" htmlFor="t-desc">
          <Textarea
            id="t-desc"
            rows={4}
            placeholder="Add context, acceptance criteria, links…"
            {...form.register('description')}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Status" htmlFor="t-status">
            <Select id="t-status" {...form.register('status')}>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {TASK_STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priority" htmlFor="t-priority">
            <Select id="t-priority" {...form.register('priority')}>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {TASK_PRIORITY_LABEL[p]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Assignee" htmlFor="t-assignee">
            <Select id="t-assignee" {...form.register('assigneeId')}>
              <option value="">Unassigned</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Due date" htmlFor="t-due">
            <Input id="t-due" type="date" {...form.register('dueDate')} />
          </Field>
        </div>
        {labels.length > 0 && (
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Labels</legend>
            <div className="flex flex-wrap gap-2">
              {labels.map((l) => {
                const on = selected.includes(l.id);
                return (
                  <button
                    key={l.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      form.setValue(
                        'labelIds',
                        on ? selected.filter((x) => x !== l.id) : [...selected, l.id],
                      )
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${on ? 'border-brand-500 bg-brand-50 dark:bg-brand-600/20' : 'border-zinc-200 dark:border-zinc-700'}`}
                  >
                    <span className="size-2 rounded-full" style={{ backgroundColor: l.color }} />
                    {l.name}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" loading={form.formState.isSubmitting}>
            Create task
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
