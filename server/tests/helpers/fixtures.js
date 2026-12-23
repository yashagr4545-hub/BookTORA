import { User, Organizer, Event } from '../../src/models/index.js';
import { hashPassword } from '../../src/utils/password.js';
import { signAccessToken } from '../../src/utils/tokens.js';

let counter = 0;

export function unique(prefix = 'u') {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}-${Math.random().toString(16).slice(2, 8)}`;
}

export async function createUser({ role = 'USER', name = 'Test User' } = {}) {
  const passwordHash = await hashPassword('Str0ngPass1');
  const user = await User.create({
    name,
    email: `${unique('user')}@example.com`,
    passwordHash,
    role,
  });
  const token = signAccessToken(user);
  return { user, token, auth: `Bearer ${token}` };
}

export async function createAdmin(name = 'Admin User') {
  return createUser({ role: 'ADMIN', name });
}

export async function createOrganizer(userId, organizationName = 'Nova Live') {
  return Organizer.create({
    userId,
    organizationName,
    slug: unique('nova-live'),
    contactEmail: 'hello@novalive.example',
    contactPhone: '+91 98765 43210',
    status: 'APPROVED',
  });
}

export const minute = 60 * 1000;
export const hour = 60 * minute;
export const day = 24 * hour;

export function makeTier({
  name = 'General',
  price = 100000,
  quantityTotal = 5,
  quantitySold = 0,
  maxPerBooking = 4,
  salesStartAt = new Date(Date.now() - day),
  salesEndAt = new Date(Date.now() + 6 * day),
} = {}) {
  return {
    name,
    description: `${name} ticket`,
    price,
    quantityTotal,
    quantitySold,
    maxPerBooking,
    salesStartAt,
    salesEndAt,
  };
}

export function makeEventData(organizerId, overrides = {}) {
  const startDate = new Date(Date.now() + 7 * day);
  const endDate = new Date(startDate.getTime() + 3 * hour);
  return {
    organizerId,
    title: 'Test Music Night',
    slug: unique('test-event'),
    description: 'A great test event description that is long enough for validation.',
    category: 'MUSIC',
    tags: ['music', 'test'],
    coverImageUrl: 'https://cdn.example.com/events/cover.jpg',
    galleryImageUrls: [],
    venue: {
      name: 'Test Hall',
      addressLine: '1 Main Street',
      city: 'Mumbai',
      state: 'Maharashtra',
      country: 'India',
    },
    isOnline: false,
    startDate,
    endDate,
    timezone: 'Asia/Kolkata',
    status: 'PUBLISHED',
    isFeatured: false,
    ticketTypes: [
      makeTier({
        name: 'General',
        price: 100000,
        quantityTotal: 5,
        maxPerBooking: 4,
        salesStartAt: new Date(Date.now() - day),
        salesEndAt: new Date(startDate.getTime() - hour),
      }),
      makeTier({
        name: 'VIP',
        price: 250000,
        quantityTotal: 2,
        maxPerBooking: 2,
        salesStartAt: new Date(Date.now() - day),
        salesEndAt: new Date(startDate.getTime() - hour),
      }),
    ],
    ...overrides,
  };
}

export async function createEvent(organizerId, overrides = {}) {
  return Event.create(makeEventData(organizerId, overrides));
}

export function tierByName(event, name = 'General') {
  return event.ticketTypes.find((tier) => tier.name === name);
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
