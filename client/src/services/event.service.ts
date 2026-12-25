import { ApiError, apiGet } from './api';
import {
  DEFAULT_EVENTS_PAGE_SIZE,
  type EventCategory,
  type EventCategoryCount,
  type EventCategoryListResult,
  type EventDetailResult,
  type EventDetails,
  type EventListResult,
  type EventQueryParams,
  type EventSummary,
  type RelatedEventsResult,
} from '@/types/event';

/**
 * Typed event service based on docs/API_SPECIFICATION.md §2.3:
 *   GET /events
 *   GET /events/featured
 *   GET /events/categories
 *   GET /events/:slug
 *
 * All event data comes from the BOOKTORA API and MongoDB. There is no sample
 * data fallback: if the API fails, the error is shown to the user.
 */

export function serializeEventParams(
  params: EventQueryParams = {}
): Record<string, string | number | boolean | undefined> {
  const result: Record<string, string | number | boolean | undefined> = {};
  if (params.q) result.q = params.q;
  if (params.category) result.category = params.category;
  if (params.city) result.city = params.city;
  if (params.dateFrom) result.dateFrom = params.dateFrom;
  if (params.dateTo) result.dateTo = params.dateTo;
  if (typeof params.priceMin === 'number') result.priceMin = params.priceMin;
  if (typeof params.priceMax === 'number') result.priceMax = params.priceMax;
  if (params.free) result.free = 'true';
  if (params.sort) result.sort = params.sort;
  if (params.page) result.page = params.page;
  if (params.limit) result.limit = params.limit;
  return result;
}

function normalizeListPayload(payload: unknown): EventSummary[] {
  if (Array.isArray(payload)) return payload as EventSummary[];
  if (payload && typeof payload === 'object' && Array.isArray((payload as { events?: unknown }).events)) {
    return (payload as { events: EventSummary[] }).events;
  }
  return [];
}

export async function getEvents(params: EventQueryParams = {}): Promise<EventListResult> {
  const envelope = await apiGet<EventSummary[] | { events: EventSummary[] }>('/events', serializeEventParams(params));
  const events = normalizeListPayload(envelope.data);
  const meta = envelope.meta ?? {
    page: params.page ?? 1,
    limit: params.limit ?? DEFAULT_EVENTS_PAGE_SIZE,
    total: events.length,
    totalPages: events.length > 0 ? 1 : 0,
  };
  return { events, meta };
}

export async function getFeaturedEvents(limit = 4): Promise<{ events: EventSummary[] }> {
  const envelope = await apiGet<EventSummary[] | { events: EventSummary[] }>('/events/featured', {
    limit,
  });
  return { events: normalizeListPayload(envelope.data) };
}

export async function getEventCategories(): Promise<EventCategoryListResult> {
  const envelope = await apiGet<EventCategoryCount[]>('/events/categories');
  const categories = Array.isArray(envelope.data) ? envelope.data : [];
  const total =
    typeof envelope.meta?.total === 'number'
      ? envelope.meta.total
      : categories.reduce((sum, item) => sum + item.count, 0);
  return { categories, total };
}

export async function getEventBySlug(slug: string): Promise<EventDetailResult> {
  const trimmed = slug.trim();
  if (!trimmed) {
    throw new ApiError('Event not found', 404);
  }

  const envelope = await apiGet<EventDetails | { event: EventDetails }>(
    `/events/${encodeURIComponent(trimmed)}`
  );
  const payload = envelope.data;
  const event =
    payload && typeof payload === 'object' && 'event' in payload
      ? (payload as { event: EventDetails }).event
      : (payload as EventDetails);
  if (!event || typeof event !== 'object' || !event.slug) {
    throw new ApiError('Event not found', 404);
  }
  return { event };
}

export async function getRelatedEvents(
  currentSlug: string,
  category: EventCategory,
  limit = 3
): Promise<RelatedEventsResult> {
  const envelope = await apiGet<EventSummary[] | { events: EventSummary[] }>('/events', {
    category,
    sort: 'startDate',
    page: 1,
    limit: limit + 1,
  });
  const events = normalizeListPayload(envelope.data)
    .filter((event) => event.slug !== currentSlug)
    .slice(0, limit);
  return { events };
}
