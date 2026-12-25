import * as eventService from '../services/event.service.js';
import { catchAsync } from '../utils/catchAsync.js';
import { sendResponse } from '../utils/sendResponse.js';

/**
 * GET /api/events
 */
export const listEvents = catchAsync(async (req, res) => {
  const { events, meta } = await eventService.listPublicEvents({ query: req.query });

  return sendResponse(res, {
    statusCode: 200,
    message: 'Events fetched',
    data: events,
    meta,
  });
});

/**
 * GET /api/events/featured
 */
export const listFeaturedEvents = catchAsync(async (req, res) => {
  const events = await eventService.listFeaturedEvents({ limit: req.query.limit });

  return sendResponse(res, {
    statusCode: 200,
    message: 'Featured events fetched',
    data: events,
  });
});

/**
 * GET /api/events/categories
 * Category counts for published, upcoming events (home page category cards).
 */
export const listEventCategories = catchAsync(async (req, res) => {
  const categories = await eventService.listPublicCategoryCounts();
  const total = categories.reduce((sum, item) => sum + item.count, 0);

  return sendResponse(res, {
    statusCode: 200,
    message: 'Event categories fetched',
    data: categories,
    meta: { total },
  });
});

/**
 * GET /api/events/:slug
 */
export const getEventBySlug = catchAsync(async (req, res) => {
  const event = await eventService.getPublicEventBySlug(req.params.slug);

  return sendResponse(res, {
    statusCode: 200,
    message: 'Event fetched',
    data: event,
  });
});
