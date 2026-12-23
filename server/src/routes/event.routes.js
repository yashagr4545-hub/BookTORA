import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import {
  eventListQuerySchema,
  eventSlugParamSchema,
  featuredEventsQuerySchema,
} from '../validators/event.validator.js';
import {
  getEventBySlug,
  listEvents,
  listFeaturedEvents,
} from '../controllers/event.controller.js';

const router = Router();

// Public read-only catalogue. /featured must be registered before /:slug.
router.get('/featured', validate({ query: featuredEventsQuerySchema }), listFeaturedEvents);
router.get('/', validate({ query: eventListQuerySchema }), listEvents);
router.get('/:slug', validate({ params: eventSlugParamSchema }), getEventBySlug);

export default router;
