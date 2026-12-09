import * as Popover from '@radix-ui/react-popover';
import { Bell, CheckCheck } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import clsx from 'clsx';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { Notification } from '@/lib/types';
import { timeAgo } from '@/lib/format';
import { Button, Spinner } from '@/components/ui';

export function NotificationsButton() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const count = useQuery({
    queryKey: ['notifications', 'count'],
    queryFn: () => api.get<{ count: number }>('/notifications/unread-count'),
    refetchInterval: 60_000,
  });
  const list = useQuery({
    queryKey: ['notifications', 'list'],
    queryFn: () => api.page<Notification>('/notifications?limit=20'),
    enabled: open,
  });
  const invalidate = () => qc.invalidateQueries({ queryKey: ['notifications'] });
  const readAll = useMutation({
    mutationFn: () => api.post('/notifications/read-all'),
    onSuccess: invalidate,
  });
  const unread = count.data?.count ?? 0;

  const openOne = async (n: Notification) => {
    if (!n.readAt) await api.patch(`/notifications/${n.id}/read`, {}).then(invalidate);
    setOpen(false);
    if (n.payload.link) navigate(n.payload.link);
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        className="relative inline-flex size-9 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
      >
        <Bell className="size-5" />
        {unread > 0 && (
          <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          className="card z-50 w-[22rem] max-w-[calc(100vw-1rem)] p-0 shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
            <h2 className="text-sm font-semibold">Notifications</h2>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => readAll.mutate()}
              disabled={!unread}
              loading={readAll.isPending}
            >
              <CheckCheck className="size-4" /> Mark all read
            </Button>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {list.isPending ? (
              <div className="flex justify-center p-6">
                <Spinner />
              </div>
            ) : list.isError ? (
              <p className="p-6 text-center text-sm muted">Couldn't load notifications.</p>
            ) : !list.data.data.length ? (
              <p className="p-8 text-center text-sm muted">You're all caught up.</p>
            ) : (
              <ul>
                {list.data.data.map((n) => (
                  <li key={n.id}>
                    <button
                      onClick={() => openOne(n)}
                      className={clsx(
                        'flex w-full gap-3 px-4 py-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/60',
                        !n.readAt && 'bg-brand-50/60 dark:bg-brand-600/10',
                      )}
                    >
                      <span
                        className={clsx(
                          'mt-1.5 size-2 shrink-0 rounded-full',
                          n.readAt ? 'bg-transparent' : 'bg-brand-600',
                        )}
                        aria-hidden
                      />
                      <span className="min-w-0">
                        <span className="block text-sm">{n.payload.title}</span>
                        <span className="text-xs muted">{timeAgo(n.createdAt)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
