import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import {
  DEFAULT_EVENTS_PAGE_SIZE,
  EVENT_CATEGORIES,
  EVENT_SORTS,
  type EventCategory,
  type EventQueryParams,
  type EventSort,
} from '@/types/event';

export interface EventFilters {
  q: string;
  category: EventCategory | '';
  city: string;
  dateFrom: string;
  dateTo: string;
  /** Minor units (paise), matching the API query parameters. */
  priceMin?: number;
  priceMax?: number;
  free: boolean;
  sort: EventSort;
  page: number;
}

const searchParamsSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  category: z.enum(EVENT_CATEGORIES).optional().catch(undefined),
  city: z.string().trim().max(60).optional().catch(undefined),
  dateFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
  dateTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
  priceMin: z.coerce.number().int().min(0).optional().catch(undefined),
  priceMax: z.coerce.number().int().min(0).optional().catch(undefined),
  free: z.literal('true').optional().catch(undefined),
  sort: z.enum(EVENT_SORTS).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
});

export const DEFAULT_FILTERS: EventFilters = {
  q: '',
  category: '',
  city: '',
  dateFrom: '',
  dateTo: '',
  priceMin: undefined,
  priceMax: undefined,
  free: false,
  sort: 'startDate',
  page: 1,
};

/**
 * Parse URL search params into validated filters. Unknown or invalid values
 * are ignored and fall back to safe defaults.
 */
export function parseEventFilters(input: URLSearchParams | string): EventFilters {
  const params = typeof input === 'string' ? new URLSearchParams(input) : input;
  const raw: Record<string, string> = {};
  params.forEach((value, key) => {
    if (value.trim() !== '') raw[key] = value;
  });
  const parsed = searchParamsSchema.safeParse(raw);
  if (!parsed.success) return { ...DEFAULT_FILTERS };
  const data = parsed.data;
  return {
    q: data.q ?? '',
    category: data.category ?? '',
    city: data.city ?? '',
    dateFrom: data.dateFrom ?? '',
    dateTo: data.dateTo ?? '',
    priceMin: data.priceMin,
    priceMax: data.priceMax,
    free: data.free === 'true',
    sort: data.sort ?? 'startDate',
    page: data.page ?? 1,
  };
}

/** Convert filters into URL search params, omitting default values. */
export function filtersToSearchParams(filters: EventFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.city) params.set('city', filters.city);
  if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) params.set('dateTo', filters.dateTo);
  if (typeof filters.priceMin === 'number') params.set('priceMin', String(filters.priceMin));
  if (typeof filters.priceMax === 'number') params.set('priceMax', String(filters.priceMax));
  if (filters.free) params.set('free', 'true');
  if (filters.sort !== 'startDate') params.set('sort', filters.sort);
  if (filters.page > 1) params.set('page', String(filters.page));
  return params;
}

export function filtersToQueryParams(filters: EventFilters): EventQueryParams {
  return {
    q: filters.q || undefined,
    category: filters.category || undefined,
    city: filters.city || undefined,
    dateFrom: filters.dateFrom || undefined,
    dateTo: filters.dateTo || undefined,
    priceMin: filters.priceMin,
    priceMax: filters.priceMax,
    free: filters.free || undefined,
    sort: filters.sort,
    page: filters.page,
    limit: DEFAULT_EVENTS_PAGE_SIZE,
  };
}

export function hasActiveEventFilters(filters: EventFilters): boolean {
  return Boolean(
    filters.q ||
      filters.category ||
      filters.city ||
      filters.dateFrom ||
      filters.dateTo ||
      typeof filters.priceMin === 'number' ||
      typeof filters.priceMax === 'number' ||
      filters.free
  );
}

/**
 * URL-synced filter state for /events. The URL is the single source of truth,
 * so links are shareable and browser back/forward restore previous views.
 */
export function useEventFilters() {
  const [searchParams, setSearchParams] = useSearchParams();
  const searchKey = searchParams.toString();

  const filters = useMemo(() => parseEventFilters(new URLSearchParams(searchKey)), [searchKey]);
  const queryParams = useMemo(() => filtersToQueryParams(filters), [filters]);

  const updateFilters = useCallback(
    (patch: Partial<EventFilters>) => {
      const next: EventFilters = { ...filters, ...patch };
      if (patch.page === undefined) next.page = 1;
      setSearchParams(filtersToSearchParams(next));
    },
    [filters, setSearchParams]
  );

  const clearFilters = useCallback(() => {
    setSearchParams(new URLSearchParams());
  }, [setSearchParams]);

  return {
    filters,
    queryParams,
    hasActiveFilters: hasActiveEventFilters(filters),
    updateFilters,
    clearFilters,
  };
}
