import type { AuthUser } from '@/types/auth';

/**
 * In-memory auth session store. The access token and user never touch
 * localStorage/sessionStorage. The refresh token stays in an HttpOnly cookie
 * owned by the API, so restoring a session after reload uses /auth/refresh.
 */

export interface AuthSession {
  user: AuthUser | null;
  accessToken: string | null;
}

let session: AuthSession = { user: null, accessToken: null };
const listeners = new Set<(session: AuthSession) => void>();

export function getAuthSession(): AuthSession {
  return session;
}

export function getAccessToken(): string | null {
  return session.accessToken;
}

export function setAuthSession(next: AuthSession): void {
  session = next;
  listeners.forEach((listener) => listener(session));
}

export function clearAuthSession(): void {
  setAuthSession({ user: null, accessToken: null });
}

export function subscribeAuth(listener: (session: AuthSession) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
