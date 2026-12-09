import { Navigate, Outlet, createBrowserRouter, useLocation } from 'react-router';
import { useAuth } from '@/lib/auth';
import { PageSkeleton } from '@/components/ui';
import { AppShell } from './AppShell';
import { Landing, LegalPage } from '@/features/public/Landing';
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from '@/features/auth/AuthPages';
import { AcceptInvitePage, AppIndex, OnboardingPage } from '@/features/workspaces/Onboarding';
import { DashboardPage } from '@/features/workspaces/Dashboard';
import { MembersPage, WorkspaceSettingsPage } from '@/features/workspaces/Members';
import { ProjectsListPage } from '@/features/projects/ProjectsList';
import { ProjectPage } from '@/features/projects/ProjectPage';
import { ReportsPage } from '@/features/reports/Analytics';
import { CalendarPage } from '@/features/reports/Calendar';
import { AccountPage } from '@/features/account/AccountPage';

function RequireAuth() {
  const { status } = useAuth();
  const loc = useLocation();
  if (status === 'loading') return <PageSkeleton />;
  if (status === 'anonymous')
    return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  return <Outlet />;
}
function GuestOnly() {
  const { status } = useAuth();
  const loc = useLocation();
  if (status === 'loading') return <PageSkeleton />;
  if (status === 'authenticated')
    return <Navigate to={(loc.state as { from?: string } | null)?.from ?? '/app'} replace />;
  return <Outlet />;
}
function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-2 p-6 text-center">
      <p className="text-5xl font-semibold">404</p>
      <p className="muted">This page doesn't exist.</p>
      <a href="/" className="text-brand-600 hover:underline">
        Go home
      </a>
    </div>
  );
}

export const router = createBrowserRouter([
  { path: '/', element: <Landing /> },
  { path: '/privacy', element: <LegalPage kind="privacy" /> },
  { path: '/terms', element: <LegalPage kind="terms" /> },
  { path: '/verify-email', element: <VerifyEmailPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  { path: '/invite/:token', element: <AcceptInvitePage /> },
  {
    element: <GuestOnly />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      { path: '/app', element: <AppIndex /> },
      { path: '/onboarding', element: <OnboardingPage /> },
      {
        path: '/w/:workspaceId',
        element: <AppShell />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'projects', element: <ProjectsListPage /> },
          { path: 'projects/:projectId', element: <ProjectPage /> },
          { path: 'calendar', element: <CalendarPage /> },
          { path: 'reports', element: <ReportsPage /> },
          { path: 'members', element: <MembersPage /> },
          { path: 'settings', element: <WorkspaceSettingsPage /> },
          { path: 'account', element: <AccountPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFound /> },
]);
