import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { z } from 'zod';
import { MailPlus, Trash2 } from 'lucide-react';
import { createInvitationSchema, type WorkspaceRole } from '@taskflow/shared';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useMembers, useWorkspace } from '@/lib/queries';
import { formatDate } from '@/lib/format';
import {
  Avatar,
  Badge,
  Button,
  ErrorState,
  Field,
  IconButton,
  Input,
  PageHeader,
  PageSkeleton,
  Select,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/dialog';

interface Invitation {
  id: string;
  email: string;
  role: WorkspaceRole;
  expiresAt: string;
  invitedBy: { name: string };
}

export function MembersPage() {
  const { workspaceId = '' } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const ws = useWorkspace(workspaceId);
  const members = useMembers(workspaceId);
  const myRole = ws.data?.role;
  const canInvite = myRole === 'OWNER' || myRole === 'MANAGER';
  const isOwner = myRole === 'OWNER';
  const invites = useQuery({
    queryKey: ['invitations', workspaceId],
    queryFn: () => api.get<Invitation[]>(`/workspaces/${workspaceId}/invitations`),
    enabled: canInvite,
  });
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);

  const form = useForm<z.input<typeof createInvitationSchema>>({
    resolver: zodResolver(createInvitationSchema),
    defaultValues: { role: 'MEMBER' },
  });
  const invite = useMutation({
    mutationFn: (v: z.input<typeof createInvitationSchema>) =>
      api.post(`/workspaces/${workspaceId}/invitations`, v),
    onSuccess: (_d, v) => {
      toast.success(`Invitation sent to ${v.email}`);
      form.reset({ email: '', role: 'MEMBER' });
      void qc.invalidateQueries({ queryKey: ['invitations', workspaceId] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api.delete(`/invitations/${id}`),
    onSuccess: () => {
      toast.success('Invitation revoked');
      void qc.invalidateQueries({ queryKey: ['invitations', workspaceId] });
    },
  });
  const changeRole = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: WorkspaceRole }) =>
      api.patch(`/workspaces/${workspaceId}/members/${userId}`, { role }),
    onSuccess: () => {
      toast.success('Role updated');
      void qc.invalidateQueries({ queryKey: ['members', workspaceId] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (userId: string) => api.delete(`/workspaces/${workspaceId}/members/${userId}`),
    onSuccess: async (_d, userId) => {
      setRemoving(null);
      if (userId === user?.id) {
        await qc.invalidateQueries({ queryKey: ['workspaces'] });
        navigate('/app');
        return;
      }
      toast.success('Member removed');
      void qc.invalidateQueries({ queryKey: ['members', workspaceId] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (members.isPending) return <PageSkeleton />;
  if (members.isError)
    return <ErrorState error={members.error} onRetry={() => members.refetch()} />;

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Members"
        description={`${members.data.length} ${members.data.length === 1 ? 'person' : 'people'} in ${ws.data?.name}`}
      />
      {params.get('welcome') && (
        <div className="rounded-xl border border-brand-200 bg-brand-50 p-4 text-sm dark:border-brand-700 dark:bg-brand-600/10">
          <strong>Your workspace is ready.</strong> Invite teammates below, or{' '}
          <button
            className="font-medium text-brand-700 underline dark:text-brand-200"
            onClick={() => navigate(`/w/${workspaceId}/projects?new=1`)}
          >
            create your first project
          </button>
          .
        </div>
      )}
      {canInvite && (
        <section className="card p-5" aria-labelledby="invite-h">
          <h2 id="invite-h" className="font-semibold">
            Invite people
          </h2>
          <form
            className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={form.handleSubmit((v) => invite.mutate(v))}
          >
            <div className="flex-1">
              <Field
                label="Email"
                htmlFor="invite-email"
                error={form.formState.errors.email?.message}
              >
                <Input
                  id="invite-email"
                  type="email"
                  placeholder="teammate@company.com"
                  {...form.register('email')}
                />
              </Field>
            </div>
            <div className="sm:w-40">
              <Field label="Role" htmlFor="invite-role">
                <Select id="invite-role" {...form.register('role')}>
                  <option value="MEMBER">Member</option>
                  {isOwner && <option value="MANAGER">Manager</option>}
                </Select>
              </Field>
            </div>
            <Button type="submit" loading={invite.isPending}>
              <MailPlus className="size-4" /> Send invite
            </Button>
          </form>
          {invites.data && invites.data.length > 0 && (
            <div className="mt-5">
              <h3 className="text-sm font-medium muted">Pending invitations</h3>
              <ul className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800">
                {invites.data.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 py-2 text-sm">
                    <span className="flex-1 truncate">{i.email}</span>
                    <Badge className="bg-zinc-100 capitalize dark:bg-zinc-800">
                      {i.role.toLowerCase()}
                    </Badge>
                    <span className="hidden text-xs muted sm:inline">
                      expires {formatDate(i.expiresAt, user?.timezone)}
                    </span>
                    <IconButton
                      label={`Revoke invitation for ${i.email}`}
                      onClick={() => revoke.mutate(i.id)}
                    >
                      <Trash2 className="size-4" />
                    </IconButton>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
      <section
        className="card divide-y divide-zinc-100 dark:divide-zinc-800"
        aria-label="Member list"
      >
        {members.data.map((m) => (
          <div key={m.user.id} className="flex flex-wrap items-center gap-3 p-4">
            <Avatar user={m.user} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {m.user.name}
                {m.user.id === user?.id && <span className="muted"> (you)</span>}
              </p>
              <p className="truncate text-xs muted">{m.user.email}</p>
            </div>
            {isOwner && m.user.id !== user?.id ? (
              <Select
                aria-label={`Role for ${m.user.name}`}
                className="h-8 w-32"
                value={m.role}
                onChange={(e) =>
                  changeRole.mutate({ userId: m.user.id, role: e.target.value as WorkspaceRole })
                }
              >
                <option value="OWNER">Owner</option>
                <option value="MANAGER">Manager</option>
                <option value="MEMBER">Member</option>
              </Select>
            ) : (
              <Badge className="bg-zinc-100 capitalize dark:bg-zinc-800">
                {m.role.toLowerCase()}
              </Badge>
            )}
            {(isOwner || m.user.id === user?.id) && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setRemoving({ id: m.user.id, name: m.user.name })}
              >
                {m.user.id === user?.id ? 'Leave' : 'Remove'}
              </Button>
            )}
          </div>
        ))}
      </section>
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={removing?.id === user?.id ? 'Leave workspace?' : `Remove ${removing?.name}?`}
        description="They will lose access to every project in this workspace immediately. Tasks assigned to them become unassigned."
        confirmLabel={removing?.id === user?.id ? 'Leave' : 'Remove'}
        loading={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing.id)}
      />
    </div>
  );
}

export function WorkspaceSettingsPage() {
  const { workspaceId = '' } = useParams();
  const ws = useWorkspace(workspaceId);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const save = useMutation({
    mutationFn: () => api.patch(`/workspaces/${workspaceId}`, { name }),
    onSuccess: () => {
      toast.success('Workspace renamed');
      void qc.invalidateQueries({ queryKey: ['workspace', workspaceId] });
      void qc.invalidateQueries({ queryKey: ['workspaces'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const archive = useMutation({
    mutationFn: () => api.delete(`/workspaces/${workspaceId}`),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['workspaces'] });
      navigate('/app');
    },
  });
  if (!ws.data) return <PageSkeleton />;
  const isOwner = ws.data.role === 'OWNER';
  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4 sm:p-6">
      <PageHeader title="Workspace settings" />
      <section className="card space-y-4 p-5">
        <Field
          label="Workspace name"
          htmlFor="ws-name"
          hint={isOwner ? undefined : 'Only owners can change workspace settings.'}
        >
          <Input
            id="ws-name"
            disabled={!isOwner}
            value={name ?? ws.data.name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        {isOwner && (
          <Button
            onClick={() => save.mutate()}
            loading={save.isPending}
            disabled={!name || name === ws.data.name || name.trim().length < 2}
          >
            Save
          </Button>
        )}
      </section>
      <section className="card p-5">
        <h2 className="font-semibold">Plan</h2>
        <p className="mt-1 text-sm muted">
          You're on the <strong>{ws.data.plan === 'PRO' ? 'Pro' : 'Free'}</strong> plan. Billing
          isn't live yet.
        </p>
      </section>
      {isOwner && (
        <section className="card border-red-200 p-5 dark:border-red-900">
          <h2 className="font-semibold text-red-700 dark:text-red-400">Archive workspace</h2>
          <p className="mt-1 text-sm muted">
            Archiving hides the workspace and all its projects for every member. Data is kept and
            can be restored by support.
          </p>
          <Button variant="danger" className="mt-4" onClick={() => setConfirm(true)}>
            Archive workspace
          </Button>
        </section>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Archive ${ws.data.name}?`}
        description="All members will lose access immediately."
        confirmLabel="Archive"
        loading={archive.isPending}
        onConfirm={() => archive.mutate()}
      />
    </div>
  );
}
