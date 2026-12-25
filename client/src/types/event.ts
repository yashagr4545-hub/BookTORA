import type { PaginationMeta } from './api';

export const EVENT_CATEGORIES = [
  'MUSIC',
  'TECH',
  'BUSINESS',
  'SPORTS',
  'ARTS',
  'FOOD',
  'COMEDY',
  'EDUCATION',
  'COMMUNITY',
  'OTHER',
] as const;

export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export const EVENT_SORTS = [
  'startDate',
  '-startDate',
  'price',
  '-price',
  '-rating',
  '-createdAt',
] as const;

export type EventSort = (typeof EVENT_SORTS)[number];

export interface Venue {
  name: string;
  addressLine?: string;
  city: string;
  state?: string;
  country: string;
  latitude?: number;
  longitude?: number;
}

export interface OrganizerSummary {
  _id?: string;
  organizationName: string;
  slug: string;
  bio?: string;
  logoUrl?: string;
  website?: string;
}

export interface TicketType {
  _id: string;
  name: string;
  description?: string;
  price: number;
  currency: string;
  maxPerBooking: number;
  salesStartAt: string;
  salesEndAt: string;
  isActive: boolean;
  /** quantityTotal - quantitySold. Never expose quantitySold publicly. */
  available: number;
}

export interface EventSummary {
  _id: string;
  title: string;
  slug: string;
  category: EventCategory;
  coverImageUrl: string;
  venue: Venue;
  startDate: string;
  endDate: string;
  timezone: string;
  minPrice: number;
  maxPrice: number;
  currency: string;
  isSoldOut: boolean;
  ratingAverage: number;
  ratingCount: number;
  isFeatured?: boolean;
  organizer: OrganizerSummary;
}

export interface EventDetails extends Omit<EventSummary, 'organizer'> {
  description: string;
  tags: string[];
  galleryImageUrls: string[];
  isOnline: boolean;
  onlineUrl?: string;
  organizer: OrganizerSummary;
  ticketTypes: TicketType[];
  status: string;
  createdAt: string;
}

export interface EventQueryParams {
  q?: string;
  category?: EventCategory;
  city?: string;
  dateFrom?: string;
  dateTo?: string;
  priceMin?: number;
  priceMax?: number;
  free?: boolean;
  sort?: EventSort;
  page?: number;
  limit?: number;
}

export interface EventCategoryCount {
  category: EventCategory;
  count: number;
}

export interface EventCategoryListResult {
  categories: EventCategoryCount[];
  total: number;
}

export interface EventListResult {
  events: EventSummary[];
  meta: PaginationMeta;
}

export interface EventDetailResult {
  event: EventDetails;
}

export interface RelatedEventsResult {
  events: EventSummary[];
}

export const DEFAULT_EVENTS_PAGE_SIZE = 9;
