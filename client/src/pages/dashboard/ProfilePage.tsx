import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, MailCheck, MailWarning, Save } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/services/api';
import * as userService from '@/services/user.service';
import { getInitials } from '@/utils/format';

const inputClass =
  'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200 disabled:bg-slate-50 disabled:text-slate-500';

const PHONE_REGEX = /^\+?\d{7,15}$/;
const HTTP_URL_REGEX = /^https?:\/\/[^\s]+$/i;

function ProfileSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading profile</span>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="mt-3 h-4 w-72" />
      <Skeleton className="mt-6 h-96 w-full rounded-2xl" />
    </div>
  );
}

export function ProfilePage() {
  const { updateUser } = useAuth();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['profile', 'me'],
    queryFn: userService.getProfile,
  });

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    if (!query.data) return;
    setName(query.data.name);
    setPhone(query.data.phone ?? '');
    setAvatarUrl(query.data.avatarUrl ?? '');
    setAvatarFailed(false);
  }, [query.data]);

  if (query.isPending) return <ProfileSkeleton />;

  if (query.isError) {
    return (
      <ErrorState
        title="Profile could not be loaded"
        message={query.error instanceof Error ? query.error.message : 'Please try again in a moment.'}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }

  const profile = query.data;
  const emailVerified = Boolean(profile.isEmailVerified);
  const trimmedAvatar = avatarUrl.trim();
  const avatarPreviewValid = HTTP_URL_REGEX.test(trimmedAvatar);

  function validate(): boolean {
    const errors: Record<string, string> = {};
    const trimmedName = name.trim();
    if (trimmedName.length < 2) errors.name = 'Name must be at least 2 characters.';
    else if (trimmedName.length > 80) errors.name = 'Name must be 80 characters or fewer.';
    const trimmedPhone = phone.trim();
    if (trimmedPhone && !PHONE_REGEX.test(trimmedPhone)) {
      errors.phone = 'Enter 7 to 15 digits, with an optional + at the start.';
    }
    if (trimmedAvatar && !HTTP_URL_REGEX.test(trimmedAvatar)) {
      errors.avatarUrl = 'Enter a valid http(s) image URL or leave it blank.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSuccessMessage(null);
    setFormError(null);
    if (!validate()) return;

    setSubmitting(true);
    try {
      const updated = await userService.updateProfile({
        name: name.trim(),
        phone: phone.trim() || null,
        avatarUrl: avatarUrl.trim() || null,
      });
      queryClient.setQueryData(['profile', 'me'], updated);
      updateUser(updated);
      setName(updated.name);
      setPhone(updated.phone ?? '');
      setAvatarUrl(updated.avatarUrl ?? '');
      setAvatarFailed(false);
      setSuccessMessage('Profile updated.');
    } catch (error) {
      if (error instanceof ApiError) {
        const errors: Record<string, string> = {};
        error.errors.forEach((item) => {
          errors[item.field] = item.message;
        });
        setFieldErrors(errors);
        setFormError(error.message);
      } else {
        setFormError('Could not update your profile. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-bold tracking-[0.16em] text-violet-600 uppercase">Account</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-navy-950">My profile</h1>
        <p className="mt-2 text-sm text-slate-600">
          View and update your personal information.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
          <h2 className="text-lg font-bold text-navy-950">Personal information</h2>

          <form className="mt-5 space-y-4" onSubmit={handleSubmit} noValidate>
            <div>
              <label htmlFor="profile-name" className="text-sm font-semibold text-navy-950">
                Full name
              </label>
              <input
                id="profile-name"
                name="name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, name: '' }));
                  setSuccessMessage(null);
                }}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? 'profile-name-error' : undefined}
                className={inputClass}
              />
              {fieldErrors.name && (
                <p id="profile-name-error" role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.name}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="profile-email" className="text-sm font-semibold text-navy-950">
                Email
              </label>
              <input
                id="profile-email"
                name="email"
                type="email"
                value={profile.email}
                disabled
                readOnly
                className={inputClass}
              />
              <p className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
                Email cannot be changed here.
                {emailVerified ? (
                  <Badge tone="success">
                    <MailCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Verified
                  </Badge>
                ) : (
                  <Badge tone="warning">
                    <MailWarning className="h-3.5 w-3.5" aria-hidden="true" />
                    Not verified
                  </Badge>
                )}
              </p>
              {!emailVerified && (
                <p className="mt-1 text-xs text-slate-500">
                  Email verification emails are not available yet.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="profile-phone" className="text-sm font-semibold text-navy-950">
                Phone number (optional)
              </label>
              <input
                id="profile-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                placeholder="+919876543210"
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, phone: '' }));
                  setSuccessMessage(null);
                }}
                aria-invalid={Boolean(fieldErrors.phone)}
                aria-describedby={fieldErrors.phone ? 'profile-phone-error' : undefined}
                className={inputClass}
              />
              {fieldErrors.phone && (
                <p id="profile-phone-error" role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.phone}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="profile-avatar" className="text-sm font-semibold text-navy-950">
                Profile image URL (optional)
              </label>
              <input
                id="profile-avatar"
                name="avatarUrl"
                type="url"
                placeholder="https://example.com/photo.jpg"
                value={avatarUrl}
                onChange={(event) => {
                  setAvatarUrl(event.target.value);
                  setAvatarFailed(false);
                  setFieldErrors((prev) => ({ ...prev, avatarUrl: '' }));
                  setSuccessMessage(null);
                }}
                aria-invalid={Boolean(fieldErrors.avatarUrl)}
                aria-describedby={fieldErrors.avatarUrl ? 'profile-avatar-error' : undefined}
                className={inputClass}
              />
              {fieldErrors.avatarUrl && (
                <p id="profile-avatar-error" role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.avatarUrl}
                </p>
              )}
              <p className="mt-1 text-xs text-slate-500">
                Image upload is not supported. Paste a link to an image instead.
              </p>
            </div>

            {formError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                {formError}
              </div>
            )}
            {successMessage && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {successMessage}
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-1">
              <Button type="submit" disabled={submitting}>
                <Save className="h-4 w-4" aria-hidden="true" />
                {submitting ? 'Saving...' : 'Save changes'}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setName(profile.name);
                  setPhone(profile.phone ?? '');
                  setAvatarUrl(profile.avatarUrl ?? '');
                  setFieldErrors({});
                  setFormError(null);
                  setSuccessMessage(null);
                  setAvatarFailed(false);
                }}
                disabled={submitting}
              >
                Reset
              </Button>
            </div>
          </form>
        </section>

        <aside className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-card">
            {avatarPreviewValid && !avatarFailed ? (
              <img
                src={trimmedAvatar}
                alt={`${name || 'User'} profile`}
                onError={() => setAvatarFailed(true)}
                className="mx-auto h-24 w-24 rounded-3xl object-cover ring-4 ring-violet-50"
              />
            ) : (
              <span className="mx-auto flex h-24 w-24 items-center justify-center rounded-3xl bg-gradient-to-br from-navy-900 to-violet-600 text-2xl font-extrabold text-white">
                {getInitials(name || profile.name)}
              </span>
            )}
            <h2 className="mt-4 text-lg font-bold text-navy-950">{name || profile.name}</h2>
            <p className="truncate text-sm text-slate-500">{profile.email}</p>
            <div className="mt-3 flex justify-center">
              <Badge tone={emailVerified ? 'success' : 'warning'}>
                {emailVerified ? 'Email verified' : 'Email not verified'}
              </Badge>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-card">
            <h2 className="text-base font-bold text-navy-950">Account</h2>
            <dl className="mt-3 space-y-2 text-slate-600">
              <div className="flex items-center justify-between gap-3">
                <dt>Role</dt>
                <dd className="font-semibold text-navy-950">{profile.role}</dd>
              </div>
              {profile.createdAt && (
                <div className="flex items-center justify-between gap-3">
                  <dt>Member since</dt>
                  <dd className="font-semibold text-navy-950">
                    {new Date(profile.createdAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default ProfilePage;
