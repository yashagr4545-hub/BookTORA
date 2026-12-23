import api, { apiGet } from './api';
import type { ApiEnvelope } from '@/types/api';
import type { AuthUser } from '@/types/auth';
import type { DashboardStatsResult } from '@/types/dashboard';

/** GET /api/users/me — full own profile (no sensitive fields). */
export async function getProfile(): Promise<AuthUser> {
  const envelope = await apiGet<{ user: AuthUser }>('/users/me');
  return envelope.data.user;
}

export interface UpdateProfileInput {
  name?: string;
  phone?: string | null;
  avatarUrl?: string | null;
}

/** PATCH /api/users/me — only name, phone and avatarUrl are accepted. */
export async function updateProfile(input: UpdateProfileInput): Promise<AuthUser> {
  const response = await api.patch<ApiEnvelope<{ user: AuthUser }>>('/users/me', input);
  return response.data.data.user;
}

/** GET /api/users/me/stats — own dashboard counts, profile completion and recent bookings. */
export async function getDashboardStats(): Promise<DashboardStatsResult> {
  const envelope = await apiGet<DashboardStatsResult>('/users/me/stats');
  return envelope.data;
}

/** PATCH /api/users/me/password — clears the server refresh session. */
export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  await api.patch('/users/me/password', input);
}
