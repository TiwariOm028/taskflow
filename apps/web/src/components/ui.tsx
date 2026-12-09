import {
  forwardRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import clsx from 'clsx';
import { AlertTriangle, Loader2 } from 'lucide-react';
import type { TaskPriority, TaskStatus } from '@taskflow/shared';
import { TASK_PRIORITY_LABEL, TASK_STATUS_LABEL } from '@taskflow/shared';
import type { UserSummary } from '@/lib/types';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const variants: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 shadow-xs disabled:bg-brand-600/60',
  secondary:
    'border border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50 shadow-xs dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800',
  ghost: 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800',
  danger: 'bg-red-600 text-white hover:bg-red-700 shadow-xs',
};

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: Variant;
    size?: 'sm' | 'md';
    loading?: boolean;
  }
>(function Button(
  { variant = 'primary', size = 'md', loading, className, children, disabled, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-70',
        size === 'sm' ? 'h-8 px-3 text-sm' : 'h-10 px-4 text-sm',
        variants[variant],
        className,
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

export const IconButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { label: string }
>(function IconButton({ label, className, children, ...props }, ref) {
  return (
    <button
      ref={ref}
      aria-label={label}
      title={label}
      className={clsx(
        'inline-flex size-9 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
});

/** Drop default width/height when the caller supplies its own (Tailwind can't resolve conflicting utilities by order). */
const sized = (defaults: string, className?: string) => {
  const c = className ?? '';
  return clsx(
    /(^|\s)(w|max-w|min-w)-/.test(c) ? '' : 'w-full',
    /(^|\s)h-/.test(c) ? '' : defaults,
    c,
  );
};
const field =
  'rounded-lg border border-zinc-300 bg-white px-3 text-sm shadow-xs placeholder:text-zinc-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 focus:outline-none disabled:opacity-60 aria-[invalid=true]:border-red-500 dark:border-zinc-700 dark:bg-zinc-900';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...p }, ref) {
    return <input ref={ref} className={clsx(field, sized('h-10', className))} {...p} />;
  },
);
export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={clsx(field, 'py-2', sized('', className))} {...p} />;
});
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, ...p }, ref) {
    return <select ref={ref} className={clsx(field, 'pr-8', sized('h-10', className))} {...p} />;
  },
);

export function Field({
  label,
  error,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
  htmlFor: string;
}) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={htmlFor}
        className="block text-sm font-medium text-zinc-700 dark:text-zinc-300"
      >
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <Loader2
      className={clsx('size-5 animate-spin text-zinc-400', className)}
      aria-label="Loading"
    />
  );
}
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={clsx('animate-pulse rounded-md bg-zinc-200/70 dark:bg-zinc-800', className)}
      aria-hidden
    />
  );
}
export function PageSkeleton() {
  return (
    <div className="space-y-4 p-6" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-4 sm:grid-cols-3">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 px-6 py-12 text-center dark:border-zinc-700">
      {icon && <div className="mb-3 text-zinc-400">{icon}</div>}
      <h3 className="font-semibold">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const status = (error as { status?: number })?.status;
  return (
    <div role="alert" className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <AlertTriangle className="mb-3 size-8 text-amber-500" />
      <h3 className="font-semibold">{status === 404 ? 'Not found' : 'Something went wrong'}</h3>
      <p className="mt-1 text-sm muted">
        {status === 404 ? "It doesn't exist or you don't have access." : (error as Error)?.message}
      </p>
      {onRetry && status !== 404 && (
        <Button variant="secondary" className="mt-4" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

const palette = [
  'bg-rose-500',
  'bg-amber-500',
  'bg-emerald-500',
  'bg-sky-500',
  'bg-violet-500',
  'bg-fuchsia-500',
  'bg-teal-500',
  'bg-orange-500',
];
export function Avatar({
  user,
  size = 'md',
}: {
  user: Pick<UserSummary, 'name' | 'avatarUrl' | 'id'> | null | undefined;
  size?: 'sm' | 'md';
}) {
  const cls = size === 'sm' ? 'size-6 text-[10px]' : 'size-8 text-xs';
  if (!user) {
    return (
      <span
        className={clsx(
          cls,
          'inline-flex shrink-0 items-center justify-center rounded-full border border-dashed border-zinc-300 text-zinc-400 dark:border-zinc-600',
        )}
        title="Unassigned"
      >
        ?
      </span>
    );
  }
  if (user.avatarUrl)
    return (
      <img
        src={user.avatarUrl}
        alt={user.name}
        title={user.name}
        className={clsx(cls, 'shrink-0 rounded-full object-cover')}
      />
    );
  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  const color = palette[[...user.id].reduce((s, c) => s + c.charCodeAt(0), 0) % palette.length];
  return (
    <span
      title={user.name}
      className={clsx(
        cls,
        color,
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white',
      )}
    >
      {initials}
    </span>
  );
}

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium',
        className,
      )}
    >
      {children}
    </span>
  );
}

const priorityStyle: Record<TaskPriority, string> = {
  LOW: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300',
  MEDIUM: 'bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
  HIGH: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  URGENT: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300',
};
export const PriorityBadge = ({ priority }: { priority: TaskPriority }) => (
  <Badge className={priorityStyle[priority]}>{TASK_PRIORITY_LABEL[priority]}</Badge>
);

export const statusDot: Record<TaskStatus, string> = {
  BACKLOG: 'bg-zinc-400',
  TODO: 'bg-sky-500',
  IN_PROGRESS: 'bg-amber-500',
  IN_REVIEW: 'bg-violet-500',
  DONE: 'bg-emerald-500',
};
export const StatusBadge = ({ status }: { status: TaskStatus }) => (
  <Badge className="bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
    <span className={clsx('size-2 rounded-full', statusDot[status])} />
    {TASK_STATUS_LABEL[status]}
  </Badge>
);

export const LabelChip = ({ label }: { label: { name: string; color: string } }) => (
  <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 px-2 py-0.5 text-[11px] font-medium dark:border-zinc-700">
    <span className="size-1.5 rounded-full" style={{ backgroundColor: label.color }} />
    {label.name}
  </span>
);

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm muted">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
