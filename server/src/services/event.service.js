import { env } from '../config/env.js';
import { EVENT_CATEGORIES, EVENT_CATEGORY_VALUES, EVENT_STATUSES } from '../config/constants.js';
import { Event, Organizer } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { buildMeta } from '../utils/pagination.js';

/**
 * Public, read-only event catalogue used by the booking/checkout flow.
 * Only PUBLISHED, upcoming events are listed. quantitySold is never exposed.
 */

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function serializePublicTicketTypes(event) {
  return (event.ticketTypes || []).map((tier) => ({
    _id: String(tier._id),
    name: tier.name,
    description: tier.description ?? null,
    price: tier.price,
    currency: tier.currency,
    maxPerBooking: tier.maxPerBooking,
    salesStartAt: tier.salesStartAt,
    salesEndAt: tier.salesEndAt,
    isActive: tier.isActive,
    available: Math.max(0, tier.quantityTotal - (tier.quantitySold ?? 0)),
  }));
}

function getPriceRange(event) {
  const tiers = event.ticketTypes || [];
  if (tiers.length === 0) {
    return { minPrice: 0, maxPrice: 0, currency: env.DEFAULT_CURRENCY };
  }
  const prices = tiers.map((tier) => tier.price);
  return {
    minPrice: Math.min(...prices),
    maxPrice: Math.max(...prices),
    currency: String(tiers[0].currency || env.DEFAULT_CURRENCY).toUpperCase(),
  };
}

function getIsSoldOut(event) {
  const tiers = event.ticketTypes || [];
  if (tiers.length === 0) return true;
  return tiers.every((tier) => !tier.isActive || (tier.quantitySold ?? 0) >= tier.quantityTotal);
}

function serializeOrganizer(organizer) {
  if (!organizer) {
    return { organizationName: 'BOOKTORA', slug: 'booktora' };
  }
  return {
    organizationName: organizer.organizationName,
    slug: organizer.slug,
    ...(organizer.bio ? { bio: organizer.bio } : {}),
    ...(organizer.logoUrl ? { logoUrl: organizer.logoUrl } : {}),
    ...(organizer.website ? { website: organizer.website } : {}),
  };
}

function serializeSummary(event, organizer) {
  const venue = event.venue || {};
  return {
    _id: String(event._id),
    title: event.title,
    slug: event.slug,
    category: event.category,
    coverImageUrl: event.coverImageUrl,
    venue: {
      name: venue.name,
      ...(venue.addressLine ? { addressLine: venue.addressLine } : {}),
      city: venue.city,
      ...(venue.state ? { state: venue.state } : {}),
      ...(venue.country ? { country: venue.country } : {}),
    },
    startDate: event.startDate,
    endDate: event.endDate,
    timezone: event.timezone,
    ...getPriceRange(event),
    isSoldOut: getIsSoldOut(event),
    ratingAverage: event.ratingAverage ?? 0,
    ratingCount: event.ratingCount ?? 0,
    isFeatured: Boolean(event.isFeatured),
    organizer: serializeOrganizer(organizer),
  };
}

function serializeDetail(event, organizer) {
  return {
    ...serializeSummary(event, organizer),
    description: event.description,
    tags: event.tags || [],
    galleryImageUrls: event.galleryImageUrls || [],
    isOnline: Boolean(event.isOnline),
    ...(event.onlineUrl ? { onlineUrl: event.onlineUrl } : {}),
    status: event.status,
    ticketTypes: serializePublicTicketTypes(event),
    createdAt: event.createdAt,
  };
}

async function loadOrganizers(events) {
  const ids = [...new Set(events.map((event) => String(event.organizerId)))];
  if (ids.length === 0) return new Map();
  const organizers = await Organizer.find({ _id: { $in: ids } })
    .select('organizationName slug bio logoUrl website')
    .lean();
  return new Map(organizers.map((organizer) => [String(organizer._id), organizer]));
}

export async function listPublicEvents({ query = {} } = {}) {
  const now = new Date();
  const page = query.page ?? 1;
  const limit = query.limit ?? 12;

  const filter = { status: EVENT_STATUSES.PUBLISHED, startDate: { $gt: now } };
  if (query.category) filter.category = query.category;
  if (query.dateFrom) filter.startDate.$gte = query.dateFrom;
  if (query.dateTo) filter.startDate.$lte = query.dateTo;
  if (query.city) {
    filter['venue.city'] = { $regex: `^${escapeRegex(query.city.trim())}$`, $options: 'i' };
  }
  if (query.q) {
    const pattern = { $regex: escapeRegex(query.q.trim()), $options: 'i' };
    filter.$or = [
      { title: pattern },
      { description: pattern },
      { tags: pattern },
      { 'venue.name': pattern },
      { 'venue.city': pattern },
    ];
  }

  const events = await Event.find(filter).limit(1000).lean();
  const organizerMap = await loadOrganizers(events);

  let items = events.map((event) => ({
    event,
    summary: serializeSummary(event, organizerMap.get(String(event.organizerId))),
  }));

  if (query.free === true) {
    items = items.filter(({ event }) =>
      (event.ticketTypes || []).some((tier) => tier.price === 0)
    );
  }

  const hasPriceMin = typeof query.priceMin === 'number';
  const hasPriceMax = typeof query.priceMax === 'number';
  if (hasPriceMin || hasPriceMax) {
    const min = hasPriceMin ? query.priceMin : 0;
    const max = hasPriceMax ? query.priceMax : Number.MAX_SAFE_INTEGER;
    items = items.filter(({ event }) =>
      (event.ticketTypes || []).some((tier) => tier.price >= min && tier.price <= max)
    );
  }

  const sort = query.sort || 'startDate';
  const byStart = (a, b) => new Date(a.event.startDate) - new Date(b.event.startDate);
  items.sort((a, b) => {
    switch (sort) {
      case '-startDate':
        return -byStart(a, b);
      case 'price':
        return a.summary.minPrice - b.summary.minPrice || byStart(a, b);
      case '-price':
        return b.summary.minPrice - a.summary.minPrice || byStart(a, b);
      case '-rating':
        return (b.event.ratingAverage ?? 0) - (a.event.ratingAverage ?? 0) || byStart(a, b);
      case '-createdAt':
        return new Date(b.event.createdAt) - new Date(a.event.createdAt);
      default:
        return byStart(a, b);
    }
  });

  const total = items.length;
  const paged = items.slice((page - 1) * limit, page * limit);

  return {
    events: paged.map((item) => item.summary),
    meta: buildMeta({ page, limit, total }),
  };
}

export async function listPublicCategoryCounts() {
  const now = new Date();
  const rows = await Event.aggregate([
    { $match: { status: EVENT_STATUSES.PUBLISHED, startDate: { $gt: now } } },
    { $group: { _id: '$category', count: { $sum: 1 } } },
  ]);
  const counts = new Map(rows.map((row) => [row._id, row.count]));
  return EVENT_CATEGORY_VALUES.filter(
    (category) => category !== EVENT_CATEGORIES.OTHER && counts.has(category)
  )
    .concat(counts.has(EVENT_CATEGORIES.OTHER) ? [EVENT_CATEGORIES.OTHER] : [])
    .map((category) => ({ category, count: counts.get(category) }));
}

export async function listFeaturedEvents({ limit = 4 } = {}) {
  const now = new Date();
  const events = await Event.find({
    status: EVENT_STATUSES.PUBLISHED,
    isFeatured: true,
    startDate: { $gt: now },
  })
    .sort({ startDate: 1 })
    .limit(limit)
    .lean();

  const organizerMap = await loadOrganizers(events);
  return events.map((event) => serializeSummary(event, organizerMap.get(String(event.organizerId))));
}

export async function getPublicEventBySlug(slug) {
  const event = await Event.findOne({
    slug: String(slug).trim().toLowerCase(),
    status: EVENT_STATUSES.PUBLISHED,
  }).lean();
  if (!event) throw ApiError.notFound('Event not found');

  const organizer = await Organizer.findById(event.organizerId)
    .select('organizationName slug bio logoUrl website')
    .lean();

  return serializeDetail(event, organizer);
}
