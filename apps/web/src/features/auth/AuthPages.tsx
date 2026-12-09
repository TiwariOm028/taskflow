import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle2, XCircle } from 'lucide-react';
import { forgotPasswordSchema, loginSchema, registerSchema } from '@taskflow/shared';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Button, Field, Input, Spinner } from '@/components/ui';
import { Logo } from '@/features/public/Landing';

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <Link to="/" className="mb-10 inline-flex">
            <Logo />
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-2 text-sm muted">{subtitle}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-6 text-sm muted">{footer}</div>}
        </div>
      </div>
      <div className="relative hidden overflow-hidden bg-brand-600 lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.18),transparent_50%)]" />
        <div className="relative flex h-full flex-col justify-end p-12 text-white">
          <blockquote className="max-w-md text-xl leading-relaxed font-medium">
            “We moved three teams onto TaskFlow in an afternoon. The board just makes sense.”
          </blockquote>
          <p className="mt-4 text-sm text-brand-100">
            Sample testimonial — replace with real customer quotes before launch.
          </p>
        </div>
      </div>
    </div>
  );
}

function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
    >
      {message}
    </div>
  );
}

const next = (loc: ReturnType<typeof useLocation>) =>
  (loc.state as { from?: string } | null)?.from ?? '/app';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const loc = useLocation();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<z.input<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  });
  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to your TaskFlow account."
      footer={
        <>
          New here?{' '}
          <Link
            className="font-medium text-brand-600 hover:underline"
            to="/register"
            state={loc.state}
          >
            Create an account
          </Link>
        </>
      }
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={handleSubmit(async (v) => {
          setError(null);
          try {
            await login(v.email, v.password);
            navigate(next(loc), { replace: true });
          } catch (e) {
            setError(errorMessage(e));
          }
        })}
      >
        <FormError message={error} />
        <Field label="Email" htmlFor="email" error={formState.errors.email?.message}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            aria-invalid={!!formState.errors.email}
            {...register('email')}
          />
        </Field>
        <Field label="Password" htmlFor="password" error={formState.errors.password?.message}>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            aria-invalid={!!formState.errors.password}
            {...register('password')}
          />
        </Field>
        <div className="flex justify-end">
          <Link to="/forgot-password" className="text-sm text-brand-600 hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" className="w-full" loading={formState.isSubmitting}>
          Sign in
        </Button>
      </form>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const { register: signUp } = useAuth();
  const navigate = useNavigate();
  const loc = useLocation();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<z.input<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
  });
  return (
    <AuthLayout
      title="Create your account"
      subtitle="Free for small teams. No credit card."
      footer={
        <>
          Already have an account?{' '}
          <Link
            className="font-medium text-brand-600 hover:underline"
            to="/login"
            state={loc.state}
          >
            Sign in
          </Link>
        </>
      }
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={handleSubmit(async (v) => {
          setError(null);
          try {
            await signUp(v.name, v.email, v.password);
            navigate(next(loc), { replace: true });
          } catch (e) {
            setError(errorMessage(e));
          }
        })}
      >
        <FormError message={error} />
        <Field label="Full name" htmlFor="name" error={formState.errors.name?.message}>
          <Input
            id="name"
            autoComplete="name"
            aria-invalid={!!formState.errors.name}
            {...register('name')}
          />
        </Field>
        <Field label="Work email" htmlFor="email" error={formState.errors.email?.message}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            aria-invalid={!!formState.errors.email}
            {...register('email')}
          />
        </Field>
        <Field
          label="Password"
          htmlFor="password"
          error={formState.errors.password?.message}
          hint="At least 10 characters with a letter and a number."
        >
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            aria-invalid={!!formState.errors.password}
            {...register('password')}
          />
        </Field>
        <Button type="submit" className="w-full" loading={formState.isSubmitting}>
          Create account
        </Button>
        <p className="text-xs muted">
          By signing up you agree to our{' '}
          <Link to="/terms" className="underline">
            Terms
          </Link>{' '}
          and{' '}
          <Link to="/privacy" className="underline">
            Privacy Policy
          </Link>
          .
        </p>
      </form>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<z.input<typeof forgotPasswordSchema>>({
    resolver: zodResolver(forgotPasswordSchema),
  });
  return (
    <AuthLayout
      title="Reset your password"
      subtitle="We'll email you a link to choose a new one."
      footer={
        <Link className="text-brand-600 hover:underline" to="/login">
          Back to sign in
        </Link>
      }
    >
      {sent ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
          If an account exists for that email, a reset link is on its way. It expires in 1 hour.
        </div>
      ) : (
        <form
          className="space-y-4"
          noValidate
          onSubmit={handleSubmit(async (v) => {
            try {
              await api.post('/auth/forgot-password', v);
              setSent(true);
            } catch (e) {
              setError(errorMessage(e));
            }
          })}
        >
          <FormError message={error} />
          <Field label="Email" htmlFor="email" error={formState.errors.email?.message}>
            <Input id="email" type="email" autoComplete="email" {...register('email')} />
          </Field>
          <Button type="submit" className="w-full" loading={formState.isSubmitting}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

const resetForm = z
  .object({ password: registerSchema.shape.password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: "Passwords don't match" });

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<z.input<typeof resetForm>>({
    resolver: zodResolver(resetForm),
  });
  return (
    <AuthLayout title="Choose a new password" subtitle="You'll be signed out of all other devices.">
      <form
        className="space-y-4"
        noValidate
        onSubmit={handleSubmit(async (v) => {
          try {
            await api.post('/auth/reset-password', {
              token: params.get('token') ?? '',
              password: v.password,
            });
            navigate('/login', { replace: true, state: { reset: true } });
          } catch (e) {
            setError(errorMessage(e));
          }
        })}
      >
        <FormError message={error} />
        <Field label="New password" htmlFor="password" error={formState.errors.password?.message}>
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            {...register('password')}
          />
        </Field>
        <Field label="Confirm password" htmlFor="confirm" error={formState.errors.confirm?.message}>
          <Input
            id="confirm"
            type="password"
            autoComplete="new-password"
            {...register('confirm')}
          />
        </Field>
        <Button type="submit" className="w-full" loading={formState.isSubmitting}>
          Update password
        </Button>
      </form>
    </AuthLayout>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const { user, setUser, status } = useAuth();
  const [state, setState] = useState<'pending' | 'ok' | 'error'>('pending');
  const [message, setMessage] = useState('');
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    api
      .post('/auth/verify-email', { token: params.get('token') ?? '' })
      .then(() => setState('ok'))
      .catch((e) => {
        setState('error');
        setMessage(errorMessage(e));
      });
  }, [params]);
  useEffect(() => {
    if (state === 'ok' && user && !user.emailVerified) setUser({ ...user, emailVerified: true });
  }, [state, user, setUser]);
  return (
    <AuthLayout title="Email verification">
      {state === 'pending' ? (
        <Spinner />
      ) : state === 'ok' ? (
        <div className="space-y-4">
          <p className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-5" /> Your email is verified.
          </p>
          <Link to={status === 'authenticated' ? '/app' : '/login'}>
            <Button>Continue</Button>
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="flex items-center gap-2 text-red-600">
            <XCircle className="size-5" /> {message}
          </p>
          <p className="text-sm muted">
            Sign in and use “Resend email” from the banner to get a new link.
          </p>
        </div>
      )}
    </AuthLayout>
  );
}
