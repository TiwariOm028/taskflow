import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { createWorkspaceSchema } from '@taskflow/shared';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useWorkspaces } from '@/lib/queries';
import { Button, Field, Input, PageSkeleton } from '@/components/ui';
import { AuthLayout } from '@/features/auth/AuthPages';

/** /app → last-used workspace, first workspace, or onboarding. */
export function AppIndex() {
  const { data, isPending } = useWorkspaces();
  if (isPending) return <PageSkeleton />;
  let last: string | null = null;
  try {
    last = localStorage.getItem('tf-last-ws');
  } catch {
    /* ignore */
  }
  const target = data?.find((w) => w.id === last) ?? data?.[0];
  return <Navigate to={target ? `/w/${target.id}` : '/onboarding'} replace />;
}

export function OnboardingPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data: existing } = useWorkspaces();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<z.input<typeof createWorkspaceSchema>>({
    resolver: zodResolver(createWorkspaceSchema),
  });
  return (
    <AuthLayout
      title={
        existing?.length ? 'Create a workspace' : `Welcome, ${user?.name.split(' ')[0] ?? ''}!`
      }
      subtitle="A workspace holds your team's projects. You can invite people next."
      footer={
        existing?.length ? (
          <Link to="/app" className="text-brand-600 hover:underline">
            Back to my workspaces
          </Link>
        ) : (
          'Joining a team? Open the invitation link from your email.'
        )
      }
    >
      <form
        className="space-y-4"
        onSubmit={handleSubmit(async (v) => {
          try {
            const ws = await api.post<{ id: string }>('/workspaces', v);
            await qc.invalidateQueries({ queryKey: ['workspaces'] });
            navigate(`/w/${ws.id}/members?welcome=1`);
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
        <Field label="Workspace name" htmlFor="name" error={formState.errors.name?.message}>
          <Input id="name" placeholder="Acme Inc." autoFocus {...register('name')} />
        </Field>
        <Button type="submit" className="w-full" loading={formState.isSubmitting}>
          Create workspace
        </Button>
      </form>
    </AuthLayout>
  );
}

interface InvitePreview {
  workspace: { id: string; name: string };
  invitedBy: string;
  email: string;
  role: string;
  status: string;
}

export function AcceptInvitePage() {
  const { token = '' } = useParams();
  const { user, status } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const preview = useQuery({
    queryKey: ['invite', token],
    queryFn: () => api.get<InvitePreview>(`/invitations/${token}`),
    retry: false,
  });
  const accept = useMutation({
    mutationFn: () => api.post<{ workspaceId: string }>(`/invitations/${token}/accept`),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: ['workspaces'] });
      navigate(`/w/${r.workspaceId}`);
    },
  });
  const decline = useMutation({
    mutationFn: () => api.post(`/invitations/${token}/decline`),
    onSuccess: () => navigate('/app'),
  });

  if (preview.isPending || status === 'loading') return <PageSkeleton />;
  if (preview.isError)
    return (
      <AuthLayout
        title="Invitation not found"
        subtitle="This link is invalid or the workspace no longer exists."
        footer={
          <Link to="/" className="text-brand-600">
            Go home
          </Link>
        }
      >
        {null}
      </AuthLayout>
    );
  const inv = preview.data;
  const here = `/invite/${token}`;
  return (
    <AuthLayout
      title={`Join ${inv.workspace.name}`}
      subtitle={
        <>
          {inv.invitedBy} invited <strong>{inv.email}</strong> as {inv.role.toLowerCase()}.
        </>
      }
    >
      {inv.status !== 'PENDING' ? (
        <p className="text-sm muted">
          This invitation is {inv.status.toLowerCase()}. Ask for a new one if you still need access.
        </p>
      ) : status !== 'authenticated' ? (
        <div className="space-y-3">
          <p className="text-sm muted">Sign in or create an account with {inv.email} to accept.</p>
          <div className="flex gap-2">
            <Link to="/register" state={{ from: here }}>
              <Button>Create account</Button>
            </Link>
            <Link to="/login" state={{ from: here }}>
              <Button variant="secondary">Sign in</Button>
            </Link>
          </div>
        </div>
      ) : user?.email !== inv.email ? (
        <p className="text-sm text-amber-700 dark:text-amber-300">
          You're signed in as {user?.email}. Sign in as {inv.email} to accept this invitation.
        </p>
      ) : !user.emailVerified ? (
        <p className="text-sm text-amber-700 dark:text-amber-300">
          Verify your email first. Check your inbox for the verification link, then come back here.
        </p>
      ) : (
        <div className="space-y-3">
          {(accept.error || decline.error) && (
            <p role="alert" className="text-sm text-red-600">
              {errorMessage(accept.error ?? decline.error)}
            </p>
          )}
          <div className="flex gap-2">
            <Button onClick={() => accept.mutate()} loading={accept.isPending}>
              Accept invitation
            </Button>
            <Button
              variant="secondary"
              onClick={() => decline.mutate()}
              loading={decline.isPending}
            >
              Decline
            </Button>
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
