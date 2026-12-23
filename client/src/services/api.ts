import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { env } from '@/lib/env';
import {
  clearAuthSession,
  getAccessToken,
  setAuthSession,
} from '@/lib/authToken';
import type { ApiEnvelope, ApiFieldError } from '@/types/api';
import type { AuthSessionPayload } from '@/types/auth';

export class ApiError extends Error {
  status: number | null;
  errors: ApiFieldError[];

  constructor(message: string, status: number | null = null, errors: ApiFieldError[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
  }
}

interface ApiErrorBody {
  success?: boolean;
  message?: string;
  errors?: ApiFieldError[];
}

/**
 * Single configured Axios instance for the BOOKTORA API.
 * - baseURL comes from VITE_API_URL.
 * - withCredentials sends the HttpOnly refresh cookie on auth calls.
 * - Bearer access token is read from the in-memory auth store.
 * - A 401 on a non-auth request triggers one refresh attempt, then a retry.
 */
export const api = axios.create({
  baseURL: env.apiUrl,
  withCredentials: true,
  timeout: 15_000,
  headers: { Accept: 'application/json' },
});

// Used only to refresh the access token, so it never recurses into interceptors.
const refreshClient = axios.create({
  baseURL: env.apiUrl,
  withCredentials: true,
  timeout: 15_000,
  headers: { Accept: 'application/json' },
});

let refreshPromise: Promise<string | null> | null = null;

export function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = refreshClient
      .post<ApiEnvelope<AuthSessionPayload>>('/auth/refresh')
      .then((response) => {
        const payload = response.data?.data;
        if (!payload?.accessToken || !payload?.user) return null;
        setAuthSession({ user: payload.user, accessToken: payload.accessToken });
        return payload.accessToken;
      })
      .catch(() => {
        clearAuthSession();
        return null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }
  return config;
});

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

api.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError<ApiErrorBody>;
      const original = axiosError.config as RetriableRequestConfig | undefined;
      const status = axiosError.response?.status ?? null;
      const url = String(original?.url ?? '');

      if (status === 401 && original && !original._retry && !url.includes('/auth/')) {
        original._retry = true;
        const token = await refreshAccessToken();
        if (token) {
          original.headers.set('Authorization', `Bearer ${token}`);
          return api(original);
        }
      }

      const body = axiosError.response?.data;
      const message =
        typeof body?.message === 'string' && body.message.length > 0
          ? body.message
          : status
            ? `Request failed with status ${status}. Please try again.`
            : 'Network error. Check your connection and try again.';
      const fieldErrors = Array.isArray(body?.errors) ? body.errors : [];
      return Promise.reject(new ApiError(message, status, fieldErrors));
    }
    if (error instanceof Error) {
      return Promise.reject(error);
    }
    return Promise.reject(new ApiError('Unexpected error. Please try again.'));
  }
);

/** Helper for services: GET a path and return the typed envelope. */
export async function apiGet<T>(
  url: string,
  params?: Record<string, string | number | boolean | undefined>
): Promise<ApiEnvelope<T>> {
  const response = await api.get<ApiEnvelope<T>>(url, { params });
  return response.data;
}

export default api;
