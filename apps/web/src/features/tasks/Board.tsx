import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import clsx from 'clsx';
import { TASK_STATUSES, TASK_STATUS_LABEL, type TaskStatus } from '@taskflow/shared';
import { api, errorMessage } from '@/lib/api';
import type { Task } from '@/lib/types';
import { statusDot } from '@/components/ui';
import { TaskCardBody } from './shared';

type Columns = Record<TaskStatus, Task[]>;
const group = (tasks: Task[]): Columns => {
  const cols = Object.fromEntries(
    TASK_STATUSES.map((s) => [s, [] as Task[]]),
  ) as unknown as Columns;
  for (const t of [...tasks].sort((a, b) => a.position - b.position)) cols[t.status].push(t);
  return cols;
};

function SortableCard({
  task,
  projectKey,
  tz,
  onOpen,
}: {
  task: Task;
  projectKey: string;
  tz?: string;
  onOpen: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { status: task.status },
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onClick={() => onOpen(task.id)}
      onKeyDown={(e) => {
        listeners?.onKeyDown?.(e);
        if (e.key === 'Enter' && !e.defaultPrevented) onOpen(task.id);
      }}
      aria-label={`${projectKey}-${task.number} ${task.title}. Press space to drag, enter to open.`}
      className={clsx(
        'card cursor-grab p-3 transition-shadow hover:shadow-md active:cursor-grabbing',
        isDragging && 'opacity-40',
      )}
    >
      <TaskCardBody task={task} projectKey={projectKey} tz={tz} />
    </li>
  );
}

function Column({
  status,
  tasks,
  children,
  onAdd,
}: {
  status: TaskStatus;
  tasks: Task[];
  children: React.ReactNode;
  onAdd: (s: TaskStatus) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${status}`, data: { status } });
  return (
    <section
      aria-label={`${TASK_STATUS_LABEL[status]} column`}
      className={clsx(
        'flex w-72 shrink-0 flex-col rounded-xl bg-zinc-100/80 p-2 dark:bg-zinc-900/60',
        isOver && 'ring-2 ring-brand-500/40',
      )}
    >
      <header className="flex items-center gap-2 px-2 py-1.5">
        <span className={clsx('size-2 rounded-full', statusDot[status])} />
        <h3 className="text-sm font-semibold">{TASK_STATUS_LABEL[status]}</h3>
        <span className="text-xs muted">{tasks.length}</span>
        <button
          onClick={() => onAdd(status)}
          className="ml-auto rounded p-1 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800"
          aria-label={`Add task to ${TASK_STATUS_LABEL[status]}`}
        >
          <Plus className="size-4" />
        </button>
      </header>
      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className="flex min-h-24 flex-1 flex-col gap-2 p-1">
          {children}
        </ul>
      </SortableContext>
    </section>
  );
}

/** Kanban board with optimistic drag-and-drop, server validation and rollback on failure. */
export function Board({
  tasks,
  projectId,
  projectKey,
  tz,
  onOpen,
  onAdd,
}: {
  tasks: Task[];
  projectId: string;
  projectKey: string;
  tz?: string;
  onOpen: (id: string) => void;
  onAdd: (s: TaskStatus) => void;
}) {
  const qc = useQueryClient();
  const [columns, setColumns] = useState<Columns>(() => group(tasks));
  const [activeId, setActiveId] = useState<string | null>(null);
  const dragging = useRef(false);
  const startStatus = useRef<TaskStatus | null>(null);

  // Sync from server whenever data changes, except mid-drag.
  useEffect(() => {
    if (!dragging.current) setColumns(group(tasks));
  }, [tasks]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const findColumn = (id: string): TaskStatus | null => {
    if (id.startsWith('col:')) return id.slice(4) as TaskStatus;
    return (TASK_STATUSES.find((s) => columns[s].some((t) => t.id === id)) ??
      null) as TaskStatus | null;
  };
  const active = useMemo(
    () =>
      activeId
        ? Object.values(columns)
            .flat()
            .find((t) => t.id === activeId)
        : null,
    [activeId, columns],
  );

  const onDragStart = (e: DragStartEvent) => {
    dragging.current = true;
    setActiveId(String(e.active.id));
    startStatus.current = findColumn(String(e.active.id));
  };

  const onDragOver = (e: DragOverEvent) => {
    const { active: a, over } = e;
    if (!over) return;
    const from = findColumn(String(a.id));
    const to = findColumn(String(over.id));
    if (!from || !to || from === to) return;
    setColumns((cols) => {
      const moving = cols[from].find((t) => t.id === a.id)!;
      const overIndex = cols[to].findIndex((t) => t.id === over.id);
      const index = overIndex >= 0 ? overIndex : cols[to].length;
      return {
        ...cols,
        [from]: cols[from].filter((t) => t.id !== a.id),
        [to]: [...cols[to].slice(0, index), { ...moving, status: to }, ...cols[to].slice(index)],
      };
    });
  };

  const onDragEnd = async (e: DragEndEvent) => {
    const { active: a, over } = e;
    setActiveId(null);
    const snapshot = group(tasks);
    if (!over) {
      dragging.current = false;
      setColumns(snapshot);
      return;
    }
    const status = findColumn(String(a.id));
    if (!status) return;
    let col = columns[status];
    const oldIndex = col.findIndex((t) => t.id === a.id);
    const overIndex = col.findIndex((t) => t.id === over.id);
    if (overIndex >= 0 && oldIndex !== overIndex) col = arrayMove(col, oldIndex, overIndex);
    const newIndex = col.findIndex((t) => t.id === a.id);
    const original = snapshot[startStatus.current ?? status];
    const unchanged =
      startStatus.current === status && original.findIndex((t) => t.id === a.id) === newIndex;
    setColumns((c) => ({ ...c, [status]: col }));
    dragging.current = false;
    if (unchanged) return;
    try {
      await api.post(`/tasks/${a.id}/move`, {
        status,
        afterTaskId: newIndex > 0 ? col[newIndex - 1]!.id : null,
      });
    } catch (err) {
      setColumns(snapshot); // roll back
      toast.error(`Couldn't move task: ${errorMessage(err)}`);
    } finally {
      void qc.invalidateQueries({ queryKey: ['tasks', projectId] });
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        dragging.current = false;
        setActiveId(null);
        setColumns(group(tasks));
      }}
      accessibility={{
        announcements: {
          onDragStart: () => 'Picked up task.',
          onDragOver: ({ over }) =>
            over
              ? `Over ${findColumn(String(over.id)) ? TASK_STATUS_LABEL[findColumn(String(over.id))!] : ''}.`
              : '',
          onDragEnd: ({ over }) =>
            over
              ? `Dropped in ${TASK_STATUS_LABEL[findColumn(String(over.id))!] ?? ''}.`
              : 'Dropped.',
          onDragCancel: () => 'Move cancelled.',
        },
      }}
    >
      <div className="flex gap-3 overflow-x-auto pb-4">
        {TASK_STATUSES.map((s) => (
          <Column key={s} status={s} tasks={columns[s]} onAdd={onAdd}>
            {columns[s].map((t) => (
              <SortableCard key={t.id} task={t} projectKey={projectKey} tz={tz} onOpen={onOpen} />
            ))}
            {columns[s].length === 0 && (
              <li className="rounded-lg border border-dashed border-zinc-300 p-4 text-center text-xs muted dark:border-zinc-700">
                Drop tasks here
              </li>
            )}
          </Column>
        ))}
      </div>
      <DragOverlay>
        {active ? (
          <div className="card w-68 rotate-2 p-3 shadow-xl">
            <TaskCardBody task={active} projectKey={projectKey} tz={tz} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
