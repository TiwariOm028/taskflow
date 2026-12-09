import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router';
import * as DM from '@radix-ui/react-dropdown-menu';
import clsx from 'clsx';
import {
  BarChart3,
  CalendarDays,
  Check,
  ChevronsUpDown,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Settings,
  Sun,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { useRealtime, useRoom } from '@/lib/realtime';
import { useWorkspace, useWorkspaces } from '@/lib/queries';
import { Avatar, ErrorState, IconButton, PageSkeleton } from '@/components/ui';
import { NotificationsButton } from '@/features/workspaces/Notifications';
import { GlobalSearch } from '@/features/workspaces/GlobalSearch';
import { api } from '@/lib/api';
import { toast } from 'sonner';

export function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem('tf-theme', dark ? 'dark' : 'light');
    } catch {
      /* storage unavailable */
    }
  }, [dark]);
  return [dark, setDark] as const;
}

const menuItem =
  'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-zinc-100 dark:data-[highlighted]:bg-zinc-800';
const menuContent = 'card z-50 min-w-56 p-1 shadow-lg';

function WorkspaceSwitcher({ workspaceId }: { workspaceId: string }) {
  const { data: list } = useWorkspaces();
  const current = list?.find((w) => w.id === workspaceId);
  const navigate = useNavigate();
  return (
    <DM.Root>
      <DM.Trigger
        className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
        aria-label="Switch workspace"
      >
        <span className="flex size-8 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white">
          {current?.name[0]?.toUpperCase() ?? '·'}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">
            {current?.name ?? 'Workspace'}
          </span>
          <span className="block text-xs capitalize muted">{current?.role.toLowerCase()}</span>
        </span>
        <ChevronsUpDown className="size-4 text-zinc-400" />
      </DM.Trigger>
      <DM.Portal>
        <DM.Content className={menuContent} align="start" sideOffset={4}>
          <DM.Label className="px-2 py-1 text-xs font-medium muted">Workspaces</DM.Label>
          {list?.map((w) => (
            <DM.Item key={w.id} className={menuItem} onSelect={() => navigate(`/w/${w.id}`)}>
              <span className="flex-1 truncate">{w.name}</span>
              {w.id === workspaceId && <Check className="size-4 text-brand-600" />}
            </DM.Item>
          ))}
          <DM.Separator className="my-1 h-px bg-zinc-200 dark:bg-zinc-800" />
          <DM.Item className={menuItem} onSelect={() => navigate('/onboarding')}>
            <Plus className="size-4" /> New workspace
          </DM.Item>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

function UserMenu({ workspaceId }: { workspaceId: string }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [dark, setDark] = useTheme();
  return (
    <DM.Root>
      <DM.Trigger className="rounded-full" aria-label="Account menu">
        <Avatar user={user} />
      </DM.Trigger>
      <DM.Portal>
        <DM.Content className={menuContent} align="end" sideOffset={6}>
          <div className="px-2 py-1.5">
            <p className="text-sm font-medium">{user?.name}</p>
            <p className="truncate text-xs muted">{user?.email}</p>
          </div>
          <DM.Separator className="my-1 h-px bg-zinc-200 dark:bg-zinc-800" />
          <DM.Item className={menuItem} onSelect={() => navigate(`/w/${workspaceId}/account`)}>
            <UserRound className="size-4" /> Account settings
          </DM.Item>
          <DM.Item
            className={menuItem}
            onSelect={(e) => {
              e.preventDefault();
              setDark(!dark);
            }}
          >
            {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}{' '}
            {dark ? 'Light' : 'Dark'} theme
          </DM.Item>
          <DM.Separator className="my-1 h-px bg-zinc-200 dark:bg-zinc-800" />
          <DM.Item
            className={menuItem}
            onSelect={async () => {
              await logout();
              navigate('/login');
            }}
          >
            <LogOut className="size-4" /> Sign out
          </DM.Item>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

function VerifyBanner() {
  const { user } = useAuth();
  const [sent, setSent] = useState(false);
  if (!user || user.emailVerified) return null;
  return (
    <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
      Please verify <strong>{user.email}</strong> to accept invitations.{' '}
      <button
        className="font-medium underline disabled:no-underline"
        disabled={sent}
        onClick={async () => {
          await api.post('/auth/resend-verification');
          setSent(true);
          toast.success('Verification email sent');
        }}
      >
        {sent ? 'Email sent' : 'Resend email'}
      </button>
    </div>
  );
}

export function AppShell() {
  const { workspaceId = '' } = useParams();
  const ws = useWorkspace(workspaceId);
  const [mobileOpen, setMobileOpen] = useState(false);
  const qc = useQueryClient();
  useRealtime();
  useRoom(ws.data ? `workspace:${workspaceId}` : null);
  useEffect(() => {
    try {
      localStorage.setItem('tf-last-ws', workspaceId);
    } catch {
      /* ignore */
    }
  }, [workspaceId]);

  const nav = [
    { to: `/w/${workspaceId}`, label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: `/w/${workspaceId}/projects`, label: 'Projects', icon: FolderKanban },
    { to: `/w/${workspaceId}/calendar`, label: 'Calendar', icon: CalendarDays },
    { to: `/w/${workspaceId}/reports`, label: 'Reports', icon: BarChart3 },
    { to: `/w/${workspaceId}/members`, label: 'Members', icon: Users },
    { to: `/w/${workspaceId}/settings`, label: 'Settings', icon: Settings },
  ];

  const sidebar = (
    <nav aria-label="Main" className="flex h-full flex-col gap-1 p-3">
      <WorkspaceSwitcher workspaceId={workspaceId} />
      <div className="mt-3 space-y-0.5">
        {nav.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              clsx(
                'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium',
                isActive
                  ? 'bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-200'
                  : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800',
              )
            }
          >
            <n.icon className="size-4" /> {n.label}
          </NavLink>
        ))}
      </div>
      <div className="mt-auto px-2 text-xs muted">
        <Link to="/" className="hover:underline">
          TaskFlow
        </Link>{' '}
        · {ws.data?.plan === 'PRO' ? 'Pro' : 'Free plan'}
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-r border-zinc-200 bg-white lg:block dark:border-zinc-800 dark:bg-zinc-900">
        {sidebar}
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-zinc-950/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-white shadow-xl dark:bg-zinc-900">
            <IconButton
              label="Close menu"
              className="absolute top-3 right-3"
              onClick={() => setMobileOpen(false)}
            >
              <X className="size-4" />
            </IconButton>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <VerifyBanner />
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-zinc-200 bg-white/80 px-4 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/80">
          <IconButton label="Open menu" className="lg:hidden" onClick={() => setMobileOpen(true)}>
            <Menu className="size-5" />
          </IconButton>
          <GlobalSearch workspaceId={workspaceId} />
          <div className="ml-auto flex items-center gap-1">
            <NotificationsButton />
            <UserMenu workspaceId={workspaceId} />
          </div>
        </header>
        <main className="min-w-0 flex-1">
          {ws.isPending ? (
            <PageSkeleton />
          ) : ws.isError ? (
            <ErrorState
              error={ws.error}
              onRetry={() => qc.invalidateQueries({ queryKey: ['workspace', workspaceId] })}
            />
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
  );
}
