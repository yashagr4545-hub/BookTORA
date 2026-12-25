import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startTestDb, stopTestDb, clearTestDb } from './helpers/db.js';
import {
  createEvent,
  createOrganizer,
  createUser,
  day,
  hour,
  makeTier,
  unique,
} from './helpers/fixtures.js';
import { Event, Organizer, User } from '../src/models/index.js';

const app = createApp();

let organizer;

describe('Public events API used by checkout (Phase 5)', () => {
  beforeAll(async () => {
    await startTestDb();
    await Promise.all([User.init(), Organizer.init(), Event.init()]);
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    const organizerUser = await createUser({ role: 'ORGANIZER', name: 'Nova Live Owner' });
    organizer = await createOrganizer(organizerUser.user._id, 'Nova Live');
  });

  it('lists only published upcoming events with server-computed prices and organizer summary', async () => {
    const music = await createEvent(organizer._id, {
      title: 'Sunburn Arena',
      slug: 'sunburn-arena',
      category: 'MUSIC',
      isFeatured: true,
      ticketTypes: [
        makeTier({ name: 'General', price: 149900, quantityTotal: 10, maxPerBooking: 4 }),
        makeTier({ name: 'VIP', price: 499900, quantityTotal: 2, maxPerBooking: 2 }),
      ],
    });
    await createEvent(organizer._id, {
      title: 'Draft Event',
      slug: unique('draft'),
      status: 'DRAFT',
    });
    await createEvent(organizer._id, {
      title: 'Past Event',
      slug: unique('past'),
      startDate: new Date(Date.now() - 2 * day),
      endDate: new Date(Date.now() - 2 * day + hour),
      ticketTypes: [
        makeTier({
          name: 'General',
          price: 1000,
          quantityTotal: 5,
          salesStartAt: new Date(Date.now() - 10 * day),
          salesEndAt: new Date(Date.now() - 3 * day),
        }),
      ],
    });

    const res = await request(app).get('/api/events');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta).toMatchObject({ page: 1, limit: 12, total: 1, totalPages: 1 });
    const item = res.body.data[0];
    expect(item).toMatchObject({
      _id: String(music._id),
      title: 'Sunburn Arena',
      slug: 'sunburn-arena',
      minPrice: 149900,
      maxPrice: 499900,
      currency: 'INR',
      isSoldOut: false,
      organizer: { organizationName: 'Nova Live' },
    });
    expect(item).not.toHaveProperty('ticketTypes');
    expect(item.organizer).not.toHaveProperty('contactEmail');
  });

  it('filters by category, city, q, price, free and sorts results', async () => {
    await createEvent(organizer._id, {
      title: 'Mumbai Music Fest',
      slug: 'mumbai-music-fest',
      category: 'MUSIC',
      venue: {
        name: 'Jio Garden',
        city: 'Mumbai',
        state: 'Maharashtra',
        country: 'India',
      },
      ticketTypes: [makeTier({ name: 'General', price: 200000, quantityTotal: 10 })],
    });
    await createEvent(organizer._id, {
      title: 'Delhi Tech Summit',
      slug: 'delhi-tech-summit',
      category: 'TECH',
      venue: { name: 'India Expo', city: 'Delhi', country: 'India' },
      ticketTypes: [makeTier({ name: 'General', price: 50000, quantityTotal: 10 })],
    });
    const free = await createEvent(organizer._id, {
      title: 'Free Community Meetup',
      slug: 'free-community-meetup',
      category: 'COMMUNITY',
      venue: { name: 'Park', city: 'Pune', country: 'India' },
      startDate: new Date(Date.now() + 2 * day),
      endDate: new Date(Date.now() + 2 * day + hour),
      ticketTypes: [
        makeTier({
          name: 'Free',
          price: 0,
          quantityTotal: 20,
          salesStartAt: new Date(Date.now() - day),
          salesEndAt: new Date(Date.now() + 2 * day - hour),
        }),
      ],
    });

    const byCategory = await request(app).get('/api/events?category=TECH');
    expect(byCategory.body.data.map((e) => e.slug)).toEqual(['delhi-tech-summit']);

    const byCity = await request(app).get('/api/events?city=mumbai');
    expect(byCity.body.data.map((e) => e.slug)).toEqual(['mumbai-music-fest']);

    const byQuery = await request(app).get('/api/events?q=summit');
    expect(byQuery.body.data.map((e) => e.slug)).toEqual(['delhi-tech-summit']);

    const byFree = await request(app).get('/api/events?free=true');
    expect(byFree.body.data.map((e) => e.slug)).toEqual(['free-community-meetup']);

    const byPrice = await request(app).get('/api/events?priceMax=100000');
    expect(byPrice.body.data.map((e) => e.slug).sort()).toEqual([
      'delhi-tech-summit',
      'free-community-meetup',
    ]);

    const byPriceSort = await request(app).get('/api/events?sort=-price');
    expect(byPriceSort.body.data.map((e) => e.slug)).toEqual([
      'mumbai-music-fest',
      'delhi-tech-summit',
      'free-community-meetup',
    ]);

    const paged = await request(app).get('/api/events?limit=1&page=2&sort=startDate');
    expect(paged.body.data).toHaveLength(1);
    expect(paged.body.meta).toMatchObject({ page: 2, limit: 1, total: 3, totalPages: 3 });
    expect(free._id).toBeTruthy();
  });

  it('returns event details with public ticket fields and never exposes quantitySold', async () => {
    const event = await createEvent(organizer._id, {
      slug: 'detail-event',
      title: 'Detail Event',
      ticketTypes: [
        makeTier({ name: 'General', price: 149900, quantityTotal: 10, quantitySold: 3 }),
      ],
    });

    const res = await request(app).get('/api/events/detail-event');
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data._id).toBe(String(event._id));
    expect(data.slug).toBe('detail-event');
    expect(data.description).toMatch(/test event description/i);
    expect(data.ticketTypes).toHaveLength(1);
    expect(data.ticketTypes[0]).toMatchObject({
      name: 'General',
      price: 149900,
      currency: 'INR',
      maxPerBooking: 4,
      isActive: true,
      available: 7,
    });
    expect(data.ticketTypes[0]).not.toHaveProperty('quantitySold');
    expect(data.ticketTypes[0]).not.toHaveProperty('quantityTotal');
    expect(JSON.stringify(res.body)).not.toContain('quantitySold');
  });

  it('marks events with no remaining stock as sold out', async () => {
    await createEvent(organizer._id, {
      slug: 'sold-out-event',
      ticketTypes: [
        makeTier({ name: 'General', price: 50000, quantityTotal: 2, quantitySold: 2 }),
      ],
    });
    const res = await request(app).get('/api/events/sold-out-event');
    expect(res.body.data.isSoldOut).toBe(true);
    expect(res.body.data.ticketTypes[0].available).toBe(0);
  });

  it('lists featured published upcoming events only', async () => {
    await createEvent(organizer._id, { slug: 'featured-one', isFeatured: true });
    await createEvent(organizer._id, { slug: 'plain-one', isFeatured: false });
    await createEvent(organizer._id, { slug: 'draft-featured', isFeatured: true, status: 'DRAFT' });

    const res = await request(app).get('/api/events/featured?limit=5');
    expect(res.status).toBe(200);
    expect(res.body.data.map((e) => e.slug)).toEqual(['featured-one']);

    const badLimit = await request(app).get('/api/events/featured?limit=1000');
    expect(badLimit.status).toBe(400);
  });

  it('returns category counts from published upcoming events only', async () => {
    await createEvent(organizer._id, { slug: 'count-music-one', category: 'MUSIC' });
    await createEvent(organizer._id, { slug: 'count-music-two', category: 'MUSIC' });
    await createEvent(organizer._id, { slug: 'count-tech-one', category: 'TECH' });
    await createEvent(organizer._id, { slug: 'count-draft', category: 'MUSIC', status: 'DRAFT' });
    await createEvent(organizer._id, {
      slug: 'count-past',
      category: 'FOOD',
      startDate: new Date(Date.now() - 2 * day),
      endDate: new Date(Date.now() - 2 * day + hour),
      ticketTypes: [
        makeTier({
          name: 'General',
          price: 1000,
          quantityTotal: 5,
          salesStartAt: new Date(Date.now() - 10 * day),
          salesEndAt: new Date(Date.now() - 3 * day),
        }),
      ],
    });

    const res = await request(app).get('/api/events/categories');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      { category: 'MUSIC', count: 2 },
      { category: 'TECH', count: 1 },
    ]);
    expect(res.body.meta).toEqual({ total: 3 });
  });

  it('returns 404 for missing or non-published events and 400 for invalid input', async () => {
    await createEvent(organizer._id, { slug: 'hidden-draft', status: 'DRAFT' });

    expect((await request(app).get('/api/events/hidden-draft')).status).toBe(404);
    expect((await request(app).get('/api/events/does-not-exist')).status).toBe(404);
    expect((await request(app).get('/api/events?category=NOPE')).status).toBe(400);
    expect((await request(app).get('/api/events?sort=weird')).status).toBe(400);
    expect((await request(app).get('/api/events?page=0')).status).toBe(400);
    expect((await request(app).get('/api/events/Not_A_Slug')).status).toBe(400);
  });
});
