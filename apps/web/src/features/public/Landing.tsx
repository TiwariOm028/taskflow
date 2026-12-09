import { Link } from 'react-router';
import { BarChart3, Bell, FolderKanban, Lock, Sparkles, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui';

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 text-lg font-semibold tracking-tight">
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden>
        <rect width="32" height="32" rx="8" fill="#4f46e5" />
        <path d="M9 11h14M9 16h9M9 21h5" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
        <circle cx="22" cy="21" r="3" fill="#a5b4fc" />
      </svg>
      TaskFlow
    </span>
  );
}

const features = [
  {
    icon: FolderKanban,
    title: 'Boards & lists',
    body: 'Drag work across stages, or slice it in a filterable list. Same data, your view.',
  },
  {
    icon: Users,
    title: 'Workspaces & roles',
    body: 'Owners, managers and members, with permissions enforced on the server.',
  },
  {
    icon: Bell,
    title: 'Real-time collaboration',
    body: 'Comments, @mentions and live updates keep everyone on the same page.',
  },
  {
    icon: BarChart3,
    title: 'Reports that answer questions',
    body: 'Completion, overdue work and workload by person, computed server-side.',
  },
  {
    icon: Lock,
    title: 'Secure by default',
    body: 'Tenant isolation, rotating sessions, rate limits and audited activity.',
  },
  {
    icon: Sparkles,
    title: 'AI assistant (coming soon)',
    body: 'Draft task descriptions and weekly summaries. Always reviewed before saving.',
  },
];

export function Landing() {
  const { status } = useAuth();
  const authed = status === 'authenticated';
  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <nav className="flex items-center gap-2" aria-label="Public">
          <a
            href="#pricing"
            className="hidden px-3 text-sm muted hover:text-zinc-900 sm:block dark:hover:text-white"
          >
            Pricing
          </a>
          {authed ? (
            <Link to="/app">
              <Button>Open app</Button>
            </Link>
          ) : (
            <>
              <Link to="/login">
                <Button variant="ghost">Sign in</Button>
              </Link>
              <Link to="/register">
                <Button>Get started</Button>
              </Link>
            </>
          )}
        </nav>
      </header>

      <section className="mx-auto max-w-6xl px-6 pt-16 pb-20 text-center">
        <p className="mx-auto mb-5 inline-flex rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700 dark:border-brand-700 dark:bg-brand-600/10 dark:text-brand-200">
          Project management for teams that ship
        </p>
        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">
          Plan the work. Track the flow. Ship on time.
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg muted">
          TaskFlow brings projects, tasks, people and progress into one calm workspace, so your team
          spends less time coordinating and more time doing.
        </p>
        <div className="mt-10 flex justify-center gap-3">
          <Link to={authed ? '/app' : '/register'}>
            <Button className="h-11 px-6">{authed ? 'Go to your workspace' : 'Start free'}</Button>
          </Link>
          <a href="#features">
            <Button variant="secondary" className="h-11 px-6">
              See features
            </Button>
          </a>
        </div>
        <div
          className="mx-auto mt-16 max-w-5xl rounded-2xl border border-zinc-200 bg-zinc-50 p-3 shadow-2xl shadow-brand-600/10 dark:border-zinc-800 dark:bg-zinc-900"
          aria-hidden
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['To Do', 3, 'bg-sky-500'],
              ['In Progress', 2, 'bg-amber-500'],
              ['In Review', 1, 'bg-violet-500'],
              ['Done', 3, 'bg-emerald-500'],
            ].map(([name, n, c]) => (
              <div
                key={name as string}
                className="rounded-xl bg-zinc-100 p-2 text-left dark:bg-zinc-800/60"
              >
                <p className="mb-2 flex items-center gap-2 px-1 text-xs font-semibold">
                  <span className={`size-2 rounded-full ${c}`} />
                  {name}
                </p>
                {Array.from({ length: n as number }).map((_, i) => (
                  <div
                    key={i}
                    className="mb-2 rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-900"
                  >
                    <div className="h-2 w-4/5 rounded bg-zinc-200 dark:bg-zinc-700" />
                    <div className="mt-2 h-2 w-2/5 rounded bg-zinc-100 dark:bg-zinc-800" />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        id="features"
        className="border-t border-zinc-100 bg-zinc-50 py-20 dark:border-zinc-900 dark:bg-zinc-900/40"
      >
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-center text-3xl font-semibold tracking-tight">
            Everything a team needs, nothing it doesn't
          </h2>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <div key={f.title} className="card p-6">
                <f.icon className="size-6 text-brand-600" />
                <h3 className="mt-4 font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm muted">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="py-20">
        <div className="mx-auto max-w-4xl px-6">
          <h2 className="text-center text-3xl font-semibold tracking-tight">Simple pricing</h2>
          <p className="mt-3 text-center muted">
            Paid plans are not live yet. Everything is free while we're in early access.
          </p>
          <div className="mt-10 grid gap-6 sm:grid-cols-2">
            <div className="card p-8">
              <h3 className="font-semibold">Free</h3>
              <p className="mt-2 text-4xl font-semibold">$0</p>
              <ul className="mt-6 space-y-2 text-sm muted">
                <li>Unlimited projects & tasks</li>
                <li>Boards, lists, calendar</li>
                <li>Real-time collaboration</li>
              </ul>
              <Link to="/register">
                <Button className="mt-8 w-full">Get started</Button>
              </Link>
            </div>
            <div className="card border-brand-300 p-8 dark:border-brand-700">
              <h3 className="font-semibold">
                Pro{' '}
                <span className="ml-2 rounded bg-brand-50 px-2 py-0.5 text-xs text-brand-700 dark:bg-brand-600/20 dark:text-brand-200">
                  Coming soon
                </span>
              </h3>
              <p className="mt-2 text-4xl font-semibold">TBD</p>
              <ul className="mt-6 space-y-2 text-sm muted">
                <li>Everything in Free</li>
                <li>AI assistant</li>
                <li>Advanced reports & exports</li>
              </ul>
              <Button variant="secondary" className="mt-8 w-full" disabled>
                Not available yet
              </Button>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-zinc-100 py-8 text-sm muted dark:border-zinc-900">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6">
          <span>© {new Date().getFullYear()} TaskFlow</span>
          <nav className="flex gap-4" aria-label="Legal">
            <Link to="/privacy" className="hover:underline">
              Privacy
            </Link>
            <Link to="/terms" className="hover:underline">
              Terms
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

export function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  return (
    <div className="mx-auto max-w-2xl px-6 py-16">
      <Link to="/">
        <Logo />
      </Link>
      <h1 className="mt-10 text-3xl font-semibold">
        {kind === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}
      </h1>
      <p className="mt-2 text-sm muted">
        Template. Have it reviewed by counsel and replace it before launch.
      </p>
      <div className="mt-8 space-y-4 text-sm leading-relaxed">
        {kind === 'privacy' ? (
          <>
            <p>
              We collect the information you provide (name, email, workspace content) to operate the
              service. Passwords are stored only as Argon2id hashes.
            </p>
            <p>
              Workspace content is visible only to members of that workspace according to their
              role. We do not sell personal data.
            </p>
            <p>
              You can update your profile at any time and request deletion of your account by
              contacting support.
            </p>
          </>
        ) : (
          <>
            <p>
              By using TaskFlow you agree to use it lawfully and to keep your credentials secure.
            </p>
            <p>
              Workspace owners are responsible for who they invite and for content in their
              workspace.
            </p>
            <p>The service is provided “as is” during early access, without warranties.</p>
          </>
        )}
      </div>
    </div>
  );
}
