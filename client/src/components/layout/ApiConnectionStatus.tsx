import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, RefreshCw, WifiOff } from 'lucide-react';
import { ApiError } from '@/services/api';
import { getHealth } from '@/services/health.service';
import { cn } from '@/utils/cn';

export type ApiConnectionState =
  | 'connected'
  | 'backend_unavailable'
  | 'database_unavailable'
  | 'request_failed';

/** Map a failed health check to a user-facing connection state. */
export function classifyHealthError(error: unknown): Exclude<ApiConnectionState, 'connected'> {
  if (error instanceof ApiError) {
    if (error.status === 503) return 'database_unavailable';
    if (error.status === null) return 'backend_unavailable';
    return 'request_failed';
  }
  return 'request_failed';
}

const MESSAGES: Record<ApiConnectionState, string> = {
  connected: 'Connected: the BOOKTORA API and database are available.',
  backend_unavailable: 'Backend unavailable: the BOOKTORA API cannot be reached.',
  database_unavailable: 'Database unavailable: the API is running but MongoDB is not connected.',
  request_failed: 'Request failed: the API health check did not succeed.',
};

/**
 * Real backend connection state based on GET /api/health.
 * Shown on every page so users see when the API or database is down instead
 * of an empty or fake catalogue.
 */
export function ApiConnectionStatus() {
  const query = useQuery({
    queryKey: ['api-health'],
    queryFn: getHealth,
    retry: false,
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  if (query.isPending) return null;

  const state: ApiConnectionState = query.isError
    ? classifyHealthError(query.error)
    : 'connected';
  const isHealthy = state === 'connected';

  return (
    <div
      data-testid="api-connection-status"
      data-state={state}
      aria-live="polite"
      className={cn(
        'border-b text-xs font-medium',
        isHealthy && 'border-emerald-100 bg-emerald-50 text-emerald-800',
        state === 'database_unavailable' && 'border-amber-200 bg-amber-50 text-amber-900',
        (state === 'backend_unavailable' || state === 'request_failed') &&
          'border-rose-200 bg-rose-50 text-rose-800'
      )}
    >
      <div className="container-page flex items-center justify-center gap-2 py-1.5 text-center">
        {isHealthy ? (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : state === 'backend_unavailable' ? (
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>{MESSAGES[state]}</span>
        {!isHealthy && (
          <button
            type="button"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
            className="inline-flex items-center gap-1 rounded-full border border-current/30 px-2 py-0.5 text-[11px] font-semibold underline-offset-2 hover:underline disabled:opacity-60"
          >
            <RefreshCw
              className={cn('h-3 w-3', query.isFetching && 'animate-spin')}
              aria-hidden="true"
            />
            Retry
          </button>
        )}
      </div>
    </div>
  );
}

export default ApiConnectionStatus;
