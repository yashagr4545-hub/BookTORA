import { describe, it, expect, afterEach, vi } from 'vitest';
import { ApiError } from './api';
import {
  getEventBySlug,
  getEventCategories,
  getEvents,
  getFeaturedEvents,
  getRelatedEvents,
  serializeEventParams,
} from './event.service';
import { SAMPLE_EVENTS } from '@/test/fixtures/events';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('serializeEventParams', () => {
  it('maps supported filters and skips empty values', () => {
    expect(
      serializeEventParams({
        q: 'music',
        category: 'MUSIC',
        city: 'Mumbai',
        free: true,
        sort: 'price',
        page: 2,
        limit: 9,
      })
    ).toEqual({
      q: 'music',
      category: 'MUSIC',
      city: 'Mumbai',
      free: 'true',
      sort: 'price',
      page: 2,
      limit: 9,
    });

    expect(serializeEventParams({})).toEqual({});
    expect(serializeEventParams({ free: false })).toEqual({});
  });
});

describe('event service (real API only)', () => {
  it('calls the documented API endpoints for list, featured, detail and related', async () => {
    const { api } = await import('./api');
    const summary = SAMPLE_EVENTS[0];
    const meta = { page: 2, limit: 9, total: 10, totalPages: 2 };

    const getSpy = vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, message: 'Events fetched', data: [summary], meta },
    } as never);

    const list = await getEvents({ category: 'MUSIC', free: true, page: 2, limit: 9 });
    expect(getSpy).toHaveBeenCalledWith('/events', {
      params: { category: 'MUSIC', free: 'true', page: 2, limit: 9 },
    });
    expect(list.events).toHaveLength(1);
    expect(list.meta).toEqual(meta);

    getSpy.mockResolvedValueOnce({
      data: { success: true, message: 'Event fetched', data: { event: summary } },
    } as never);
    const detail = await getEventBySlug('sunburn-arena-2027');
    expect(getSpy).toHaveBeenCalledWith('/events/sunburn-arena-2027', { params: undefined });
    expect(detail.event.slug).toBe('sunburn-arena-2027');

    getSpy.mockResolvedValueOnce({
      data: { success: true, message: 'Featured fetched', data: [summary] },
    } as never);
    const featured = await getFeaturedEvents(3);
    expect(getSpy).toHaveBeenCalledWith('/events/featured', { params: { limit: 3 } });
    expect(featured.events).toHaveLength(1);

    getSpy.mockResolvedValueOnce({
      data: {
        success: true,
        message: 'Event categories fetched',
        data: [{ category: 'MUSIC', count: 2 }],
        meta: { page: 1, limit: 12, total: 2, totalPages: 1 },
      },
    } as never);
    const categoryResult = await getEventCategories();
    expect(getSpy).toHaveBeenCalledWith('/events/categories', { params: undefined });
    expect(categoryResult.categories).toEqual([{ category: 'MUSIC', count: 2 }]);
    expect(categoryResult.total).toBe(2);

    getSpy.mockResolvedValueOnce({
      data: { success: true, message: 'Events fetched', data: [summary] },
    } as never);
    const related = await getRelatedEvents('other-event', 'MUSIC', 3);
    expect(getSpy).toHaveBeenCalledWith('/events', {
      params: { category: 'MUSIC', sort: 'startDate', page: 1, limit: 4 },
    });
    expect(related.events).toHaveLength(1);

    getSpy.mockRestore();
  });

  it('does not fall back to sample data when the API fails', async () => {
    const { api } = await import('./api');
    const getSpy = vi.spyOn(api, 'get').mockRejectedValue(new ApiError('Network error', null));

    await expect(getEvents({})).rejects.toMatchObject({ status: null, message: 'Network error' });
    await expect(getFeaturedEvents(3)).rejects.toMatchObject({ status: null });
    await expect(getEventBySlug('sunburn-arena-2027')).rejects.toMatchObject({ status: null });

    getSpy.mockRestore();
  });

  it('throws a 404 ApiError for empty slugs without calling the API', async () => {
    await expect(getEventBySlug('   ')).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
      message: 'Event not found',
    });
  });
});
