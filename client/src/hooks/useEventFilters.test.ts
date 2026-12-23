import { describe, it, expect } from 'vitest';
import {
  DEFAULT_FILTERS,
  filtersToQueryParams,
  filtersToSearchParams,
  hasActiveEventFilters,
  parseEventFilters,
} from './useEventFilters';

describe('event filter URL helpers', () => {
  it('parses valid search params', () => {
    const filters = parseEventFilters(
      'q=music&category=TECH&city=Mumbai&dateFrom=2027-01-01&dateTo=2027-02-01&priceMin=100000&priceMax=300000&free=true&sort=-price&page=2'
    );
    expect(filters).toEqual({
      q: 'music',
      category: 'TECH',
      city: 'Mumbai',
      dateFrom: '2027-01-01',
      dateTo: '2027-02-01',
      priceMin: 100000,
      priceMax: 300000,
      free: true,
      sort: '-price',
      page: 2,
    });
  });

  it('falls back to safe defaults for invalid values', () => {
    expect(parseEventFilters('category=NOT_REAL&sort=bogus&page=abc&priceMin=abc&dateFrom=bad')).toEqual(
      DEFAULT_FILTERS
    );
    expect(parseEventFilters('')).toEqual(DEFAULT_FILTERS);
  });

  it('omits default values when building URL params', () => {
    expect(filtersToSearchParams(DEFAULT_FILTERS).toString()).toBe('');
    const params = filtersToSearchParams({
      ...DEFAULT_FILTERS,
      q: 'comedy',
      category: 'COMEDY',
      free: true,
      sort: 'price',
      page: 2,
      priceMax: 100000,
    });
    expect(params.get('q')).toBe('comedy');
    expect(params.get('category')).toBe('COMEDY');
    expect(params.get('free')).toBe('true');
    expect(params.get('sort')).toBe('price');
    expect(params.get('page')).toBe('2');
    expect(params.get('priceMax')).toBe('100000');
    expect(params.get('priceMin')).toBeNull();
  });

  it('builds API query params with the fixed page size', () => {
    const query = filtersToQueryParams({ ...DEFAULT_FILTERS, q: 'music' });
    expect(query).toMatchObject({
      q: 'music',
      sort: 'startDate',
      page: 1,
      limit: 9,
    });
    expect(query.category).toBeUndefined();
    expect(query.free).toBeUndefined();
  });

  it('detects active filters', () => {
    expect(hasActiveEventFilters(DEFAULT_FILTERS)).toBe(false);
    expect(hasActiveEventFilters({ ...DEFAULT_FILTERS, q: 'music' })).toBe(true);
    expect(hasActiveEventFilters({ ...DEFAULT_FILTERS, page: 2, sort: '-price' })).toBe(false);
    expect(hasActiveEventFilters({ ...DEFAULT_FILTERS, free: true })).toBe(true);
  });
});
