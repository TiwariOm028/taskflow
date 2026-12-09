import { formatDistanceToNowStrict } from 'date-fns';

/** Timestamps are stored in UTC and rendered in the user's chosen timezone. */
export function formatDate(
  iso: string | null | undefined,
  tz?: string,
  opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' },
) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(undefined, { ...opts, timeZone: tz }).format(new Date(iso));
  } catch {
    return new Intl.DateTimeFormat(undefined, opts).format(new Date(iso));
  }
}
export const formatDateTime = (iso: string, tz?: string) =>
  formatDate(iso, tz, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const timeAgo = (iso: string) => `${formatDistanceToNowStrict(new Date(iso))} ago`;
export const isOverdue = (iso: string | null, status?: string) =>
  !!iso && status !== 'DONE' && new Date(iso) < new Date();
export const formatBytes = (n: number) =>
  n < 1024
    ? `${n} B`
    : n < 1048576
      ? `${(n / 1024).toFixed(1)} KB`
      : `${(n / 1048576).toFixed(1)} MB`;

/** <input type="date"> value (YYYY-MM-DD) ↔ ISO, interpreting the date at end-of-day in the user's local time. */
export const toDateInput = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-CA') : '';
export const fromDateInput = (v: string) => (v ? new Date(`${v}T17:00:00`).toISOString() : null);
