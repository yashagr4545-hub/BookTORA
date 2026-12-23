import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/services/api';
import * as userService from '@/services/user.service';

const inputClass =
  'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200';

const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;

export function SecurityPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setFormError(null);

    const errors: Record<string, string> = {};
    if (!currentPassword) errors.currentPassword = 'Enter your current password.';
    if (!PASSWORD_REGEX.test(newPassword)) {
      errors.newPassword = 'Use 8 to 72 characters with at least one letter and one number.';
    }
    if (confirmPassword !== newPassword) {
      errors.confirmPassword = 'The new passwords do not match.';
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await userService.changePassword({ currentPassword, newPassword });
      // The login page clears the in-memory session on mount. This avoids the
      // route guard redirecting before the notice is shown.
      navigate('/login?notice=password-changed', {
        replace: true,
        state: { clearSession: true },
      });
    } catch (error) {
      setFormError(
        error instanceof ApiError
          ? error.message
          : 'Could not change your password. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-bold tracking-[0.16em] text-violet-600 uppercase">Account</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-navy-950">
          Account security
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Change your password and review how your account stays protected.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
          <h2 className="flex items-center gap-2 text-lg font-bold text-navy-950">
            <KeyRound className="h-5 w-5 text-violet-600" aria-hidden="true" />
            Change password
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            After a password change you are signed out and must sign in again with the new
            password.
          </p>

          <form className="mt-5 space-y-4" onSubmit={handleSubmit} noValidate>
            <div>
              <label htmlFor="current-password" className="text-sm font-semibold text-navy-950">
                Current password
              </label>
              <input
                id="current-password"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => {
                  setCurrentPassword(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, currentPassword: '' }));
                }}
                aria-invalid={Boolean(fieldErrors.currentPassword)}
                aria-describedby={
                  fieldErrors.currentPassword ? 'current-password-error' : undefined
                }
                className={inputClass}
              />
              {fieldErrors.currentPassword && (
                <p
                  id="current-password-error"
                  role="alert"
                  className="mt-1 text-xs font-medium text-rose-600"
                >
                  {fieldErrors.currentPassword}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="new-password" className="text-sm font-semibold text-navy-950">
                New password
              </label>
              <input
                id="new-password"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, newPassword: '' }));
                }}
                aria-invalid={Boolean(fieldErrors.newPassword)}
                aria-describedby={fieldErrors.newPassword ? 'new-password-error' : 'new-password-note'}
                className={inputClass}
              />
              <p id="new-password-note" className="mt-1 text-xs text-slate-500">
                8 to 72 characters with at least one letter and one number.
              </p>
              {fieldErrors.newPassword && (
                <p id="new-password-error" role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.newPassword}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="confirm-password" className="text-sm font-semibold text-navy-950">
                Confirm new password
              </label>
              <input
                id="confirm-password"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, confirmPassword: '' }));
                }}
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                aria-describedby={
                  fieldErrors.confirmPassword ? 'confirm-password-error' : undefined
                }
                className={inputClass}
              />
              {fieldErrors.confirmPassword && (
                <p
                  id="confirm-password-error"
                  role="alert"
                  className="mt-1 text-xs font-medium text-rose-600"
                >
                  {fieldErrors.confirmPassword}
                </p>
              )}
            </div>

            {formError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                {formError}
              </div>
            )}

            <Button type="submit" disabled={submitting}>
              <Lock className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Updating password...' : 'Update password'}
            </Button>
          </form>
        </section>

        <aside className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
            <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
              <ShieldCheck className="h-4 w-4 text-violet-600" aria-hidden="true" />
              How your account is protected
            </h2>
            <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-slate-600">
              <li>Passwords are stored only as secure one-way hashes.</li>
              <li>Your access token is kept in memory, never in browser storage.</li>
              <li>Changing your password signs out all devices immediately.</li>
              <li>Bookings and tickets are visible only to your signed-in account.</li>
            </ul>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-card">
            <h2 className="text-base font-bold text-navy-950">Account activity</h2>
            <dl className="mt-3 space-y-2 text-slate-600">
              <div className="flex items-center justify-between gap-3">
                <dt>Email</dt>
                <dd className="truncate font-semibold text-navy-950">{user?.email ?? '—'}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt>Last sign-in</dt>
                <dd className="font-semibold text-navy-950">
                  {user?.lastLoginAt
                    ? new Date(user.lastLoginAt).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })
                    : '—'}
                </dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default SecurityPage;
