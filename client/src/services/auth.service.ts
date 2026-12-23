import api, { apiGet, refreshAccessToken } from './api';
import {
  clearAuthSession,
  getAuthSession,
  setAuthSession,
} from '@/lib/authToken';
import type {
  AuthSessionPayload,
  AuthUser,
  LoginInput,
  RegisterInput,
} from '@/types/auth';
import type { ApiEnvelope } from '@/types/api';

/**
 * Auth service for the existing Phase 3 API. Access tokens live only in
 * memory; the refresh token is an HttpOnly cookie handled by the server.
 */
function applySession(payload: AuthSessionPayload): AuthSessionPayload {
  setAuthSession({ user: payload.user, accessToken: payload.accessToken });
  return payload;
}

export async function register(input: RegisterInput): Promise<AuthSessionPayload> {
  const response = await api.post<ApiEnvelope<AuthSessionPayload>>('/auth/register', input);
  return applySession(response.data.data);
}

export async function login(input: LoginInput): Promise<AuthSessionPayload> {
  const response = await api.post<ApiEnvelope<AuthSessionPayload>>('/auth/login', input);
  return applySession(response.data.data);
}

export async function refreshSession(): Promise<AuthSessionPayload | null> {
  // Use the single-flight refresh so the refresh cookie rotates only once.
  // Two concurrent calls with the same cookie would make one fail with 401
  // and clear the session that the other call just restored (React StrictMode).
  const accessToken = await refreshAccessToken();
  const session = getAuthSession();
  if (!accessToken || !session.user) {
    return null;
  }
  return { user: session.user, accessToken };
}

export async function logout(): Promise<void> {
  try {
    await api.post('/auth/logout');
  } finally {
    clearAuthSession();
  }
}

export async function fetchMe(): Promise<AuthUser> {
  const envelope = await apiGet<AuthUser>('/auth/me');
  return envelope.data;
}
