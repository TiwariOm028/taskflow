import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import type { z } from 'zod';
import { Monitor } from 'lucide-react';
import { changePasswordSchema, NOTIFICATION_TYPES, type NotificationType } from '@taskflow/shared';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import type { Me } from '@/lib/types';
import { Avatar, Button, Field, Input, PageHeader, Select } from '@/components/ui';

const TYPE_LABEL: Record<NotificationType, string> = {
  TASK_ASSIGNED: 'Task assigned to me',
  MENTIONED: 'Mentioned in a comment',
  INVITATION_RECEIVED: 'Workspace invitations',
  TASK_DUE_SOON: 'Due-date reminders',
  TASK_STATUS_CHANGED: 'Status changes on my tasks',
  PROJECT_MEMBERSHIP: 'Added to a project',
};
const zones = (() => {
  try {
    return (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf(
      'timeZone',
    );
  } catch {
    return ['UTC'];
  }
})();

interface SessionRow {
  id: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: string;
  lastUsedAt: string;
  current: boolean;
}

export function AccountPage() {
  const { user, setUser } = useAuth();
  const qc = useQueryClient();
  const [profile, setProfile] = useState({
    name: user?.name ?? '',
    timezone: user?.timezone ?? 'UTC',
    avatarUrl: user?.avatarUrl ?? '',
  });
  const prefs = user?.notificationPrefs ?? {};

  const saveProfile = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch<Me>('/users/me', body),
    onSuccess: (u) => {
      setUser(u);
      toast.success('Saved');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const pw = useForm<z.input<typeof changePasswordSchema>>({
    resolver: zodResolver(changePasswordSchema),
  });
  const sessions = useQuery({
    queryKey: ['sessions'],
    queryFn: () => api.get<SessionRow[]>('/users/me/sessions'),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api.delete(`/users/me/sessions/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sessions'] }),
  });

  const togglePref = (channel: 'inApp' | 'email', type: NotificationType, on: boolean) => {
    const next = { ...prefs, [channel]: { ...(prefs[channel] ?? {}), [type]: on } };
    saveProfile.mutate({ notificationPrefs: next });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <PageHeader title="Account" description={user?.email} />
      <section className="card space-y-4 p-5" aria-labelledby="profile-h">
        <h2 id="profile-h" className="font-semibold">
          Profile
        </h2>
        <div className="flex items-center gap-3">
          <Avatar user={user ? { ...user, avatarUrl: profile.avatarUrl || null } : null} />
          <span className="text-sm muted">
            Avatar shows your initials unless you set an image URL.
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" htmlFor="a-name">
            <Input
              id="a-name"
              value={profile.name}
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
            />
          </Field>
          <Field label="Timezone" htmlFor="a-tz" hint="Dates are shown in this timezone.">
            <Select
              id="a-tz"
              value={profile.timezone}
              onChange={(e) => setProfile({ ...profile, timezone: e.target.value })}
            >
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Avatar image URL" htmlFor="a-avatar">
          <Input
            id="a-avatar"
            type="url"
            placeholder="https://…"
            value={profile.avatarUrl}
            onChange={(e) => setProfile({ ...profile, avatarUrl: e.target.value })}
          />
        </Field>
        <Button
          loading={saveProfile.isPending}
          onClick={() =>
            saveProfile.mutate({
              name: profile.name,
              timezone: profile.timezone,
              avatarUrl: profile.avatarUrl || null,
            })
          }
        >
          Save profile
        </Button>
      </section>

      <section className="card p-5" aria-labelledby="notif-h">
        <h2 id="notif-h" className="font-semibold">
          Notifications
        </h2>
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="text-left text-xs muted">
              <th className="py-2 font-medium">Event</th>
              <th className="w-20 text-center font-medium">In-app</th>
              <th className="w-20 text-center font-medium">Email</th>
            </tr>
          </thead>
          <tbody>
            {NOTIFICATION_TYPES.map((t) => (
              <tr key={t} className="border-t border-zinc-100 dark:border-zinc-800">
                <td className="py-2">{TYPE_LABEL[t]}</td>
                <td className="text-center">
                  <input
                    type="checkbox"
                    aria-label={`${TYPE_LABEL[t]} in-app`}
                    className="size-4 accent-brand-600"
                    checked={prefs.inApp?.[t] !== false}
                    onChange={(e) => togglePref('inApp', t, e.target.checked)}
                  />
                </td>
                <td className="text-center">
                  <input
                    type="checkbox"
                    aria-label={`${TYPE_LABEL[t]} email`}
                    className="size-4 accent-brand-600"
                    checked={prefs.email?.[t] === true}
                    onChange={(e) => togglePref('email', t, e.target.checked)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card p-5" aria-labelledby="pw-h">
        <h2 id="pw-h" className="font-semibold">
          Password
        </h2>
        <form
          className="mt-3 grid gap-3 sm:grid-cols-2"
          onSubmit={pw.handleSubmit(async (v) => {
            try {
              await api.post('/users/me/password', v);
              pw.reset({ currentPassword: '', newPassword: '' });
              toast.success('Password changed. Other sessions were signed out.');
              void qc.invalidateQueries({ queryKey: ['sessions'] });
            } catch (e) {
              toast.error(errorMessage(e));
            }
          })}
        >
          <Field
            label="Current password"
            htmlFor="pw-cur"
            error={pw.formState.errors.currentPassword?.message}
          >
            <Input
              id="pw-cur"
              type="password"
              autoComplete="current-password"
              {...pw.register('currentPassword')}
            />
          </Field>
          <Field
            label="New password"
            htmlFor="pw-new"
            error={pw.formState.errors.newPassword?.message}
          >
            <Input
              id="pw-new"
              type="password"
              autoComplete="new-password"
              {...pw.register('newPassword')}
            />
          </Field>
          <div>
            <Button type="submit" loading={pw.formState.isSubmitting}>
              Change password
            </Button>
          </div>
        </form>
      </section>

      <section className="card p-5" aria-labelledby="sess-h">
        <h2 id="sess-h" className="font-semibold">
          Active sessions
        </h2>
        <ul className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800">
          {sessions.data?.map((s) => (
            <li key={s.id} className="flex items-center gap-3 py-2.5 text-sm">
              <Monitor className="size-4 text-zinc-400" />
              <div className="min-w-0 flex-1">
                <p className="truncate">{s.userAgent ?? 'Unknown device'}</p>
                <p className="text-xs muted">
                  Signed in {formatDateTime(s.createdAt, user?.timezone)}
                  {s.ip ? ` · ${s.ip}` : ''}
                </p>
              </div>
              {s.current ? (
                <span className="text-xs font-medium text-emerald-600">This device</span>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => revoke.mutate(s.id)}>
                  Revoke
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
