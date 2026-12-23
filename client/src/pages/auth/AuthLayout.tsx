import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { LogIn, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { clearAuthSession } from '@/lib/authToken';
import { ApiError } from '@/services/api';
import { useAuth } from '@/context/AuthContext';

function getSafeRedirect(value: string | null): string {
  if (!value) return '/';
  // Only allow in-app absolute paths (no scheme-relative //evil.example).
  if (!value.startsWith('/') || value.startsWith('//')) return '/';
  return value;
}

interface AuthPageShellProps {
  mode: 'login' | 'register';
  title: string;
  subtitle: string;
  submitLabel: string;
  submittingLabel: string;
  alternativeText: string;
  alternativeLinkLabel: string;
  alternativeTo: string;
  children: ReactNode;
  onSubmit: () => Promise<void>;
  footer?: ReactNode;
}

function AuthPageShell({
  mode,
  title,
  subtitle,
  submitLabel,
  submittingLabel,
  alternativeText,
  alternativeLinkLabel,
  alternativeTo,
  children,
  onSubmit,
}: AuthPageShellProps) {
  const Icon = mode === 'login' ? LogIn : UserPlus;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    // The form uses noValidate for consistent styling; check required fields and
    // email format here so the browser message is shown before any request.
    const form = event.currentTarget;
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }
    setSubmitting(true);
    setError(null);
    setFieldErrors([]);
    try {
      await onSubmit();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFieldErrors(err.errors.map((item) => item.message));
      } else {
        setError('Something went wrong. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="container-page flex min-h-[65vh] items-center justify-center py-12">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-card sm:p-9">
        <span className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-50 text-violet-600">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="text-2xl font-extrabold tracking-tight text-navy-950 sm:text-3xl">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{subtitle}</p>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit} noValidate>
          {children}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"
            >
              <p>{error}</p>
              {fieldErrors.length > 0 && (
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
                  {fieldErrors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting ? submittingLabel : submitLabel}
          </Button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-600">
          {alternativeText}{' '}
          <Link
            to={alternativeTo}
            className="font-semibold text-violet-700 underline underline-offset-2 hover:text-violet-800"
          >
            {alternativeLinkLabel}
          </Link>
        </p>
      </div>
    </section>
  );
}

const inputClass =
  'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = getSafeRedirect(searchParams.get('redirect'));
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const notice = searchParams.get('notice');
  const clearSessionOnMount = Boolean(
    (location.state as { clearSession?: boolean } | null)?.clearSession
  );

  useEffect(() => {
    if (!clearSessionOnMount) return;
    clearAuthSession();
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [clearSessionOnMount, location.pathname, location.search, navigate]);

  return (
    <AuthPageShell
      mode="login"
      title="Welcome back"
      subtitle="Sign in to reserve tickets and manage your bookings."
      submitLabel="Log in"
      submittingLabel="Signing in..."
      alternativeText="New to BOOKTORA?"
      alternativeLinkLabel="Create an account"
      alternativeTo={`/register${redirect !== '/' ? `?redirect=${encodeURIComponent(redirect)}` : ''}`}
      onSubmit={async () => {
        await login({ email: email.trim(), password });
        navigate(redirect, { replace: true });
      }}
    >
      {notice === 'password-changed' && (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          Password changed. Sign in again with your new password.
        </p>
      )}
      <div>
        <label htmlFor="login-email" className="text-sm font-semibold text-navy-950">
          Email
        </label>
        <input
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="login-password" className="text-sm font-semibold text-navy-950">
          Password
        </label>
        <input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={inputClass}
        />
      </div>
    </AuthPageShell>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = getSafeRedirect(searchParams.get('redirect'));
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  return (
    <AuthPageShell
      mode="register"
      title="Create your account"
      subtitle="One account for tickets, bookings and event updates."
      submitLabel="Create account"
      submittingLabel="Creating account..."
      alternativeText="Already have an account?"
      alternativeLinkLabel="Log in"
      alternativeTo={`/login${redirect !== '/' ? `?redirect=${encodeURIComponent(redirect)}` : ''}`}
      onSubmit={async () => {
        await register({ name: name.trim(), email: email.trim(), password });
        navigate(redirect, { replace: true });
      }}
    >
      <div>
        <label htmlFor="register-name" className="text-sm font-semibold text-navy-950">
          Name
        </label>
        <input
          id="register-name"
          name="name"
          type="text"
          autoComplete="name"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="register-email" className="text-sm font-semibold text-navy-950">
          Email
        </label>
        <input
          id="register-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="register-password" className="text-sm font-semibold text-navy-950">
          Password
        </label>
        <input
          id="register-password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={inputClass}
        />
        <p className="mt-1.5 text-xs text-slate-500">
          8–72 characters with at least one letter and one number.
        </p>
      </div>
    </AuthPageShell>
  );
}
