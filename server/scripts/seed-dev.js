/**
 * BOOKTORA development seed script.
 *
 * Adds realistic PUBLISHED events and their organizer accounts to a LOCAL
 * MongoDB database so the public website has events to show in development.
 *
 * Run from server/:  npm run seed:dev
 *
 * Safety:
 * - Refuses to run when NODE_ENV=production.
 * - Refuses to run against a non-local database unless ALLOW_NON_LOCAL_SEED=true.
 * - Never deletes data. Events are keyed by slug: a missing slug is created,
 *   an existing seeded slug is refreshed in place. Existing ticket tier ids and
 *   sold counts are kept so bookings stay consistent.
 * - Does not run automatically with the server.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(scriptDir, '../.env'), quiet: true });

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed: NODE_ENV=production. This script is for development only.');
  process.exit(1);
}

// The env validator rejects a non-positive PORT (some shells export PORT=0).
if (!process.env.PORT || Number(process.env.PORT) < 1) {
  process.env.PORT = '5000';
}

const mongoose = (await import('mongoose')).default;
const bcrypt = (await import('bcrypt')).default;
const { env } = await import('../src/config/env.js');
const { User, Organizer, Event } = await import('../src/models/index.js');
const {
  EVENT_STATUSES,
  ORGANIZER_STATUSES,
  USER_ROLES,
} = await import('../src/config/constants.js');

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
function isLocalMongoUri(uri) {
  try {
    const parsed = new URL(uri);
    return LOCAL_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

const mongoUri = env.MONGODB_URI;
if (!isLocalMongoUri(mongoUri) && process.env.ALLOW_NON_LOCAL_SEED !== 'true') {
  console.error(
    'Refusing to seed a non-local database. Use a local MONGODB_URI, or set ALLOW_NON_LOCAL_SEED=true for a development database you control.'
  );
  process.exit(1);
}

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const now = new Date();

/** Date `days` from now at a fixed UTC time (Asia/Kolkata evening slots). */
function at(days, hourUtc = 14, minute = 0) {
  const date = new Date(now.getTime() + days * DAY);
  date.setUTCHours(hourUtc, minute, 0, 0);
  return date;
}

const image = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1200&q=80`;

/**
 * Ticket tiers are priced in integer paise (INR minor units).
 * salesEndAt must be on or before the event start date.
 */
function tiers(startDate, list) {
  return list.map(([name, description, price, quantityTotal, quantitySold = 0, maxPerBooking = 6]) => ({
    name,
    description,
    price,
    currency: 'INR',
    quantityTotal,
    quantitySold,
    maxPerBooking,
    salesStartAt: new Date(now.getTime() - DAY),
    salesEndAt: new Date(startDate.getTime() - 2 * HOUR),
    isActive: true,
  }));
}

function buildEvent({
  slug,
  title,
  description,
  category,
  tags,
  imageId,
  venue,
  startDate,
  durationHours,
  organizerSlug,
  ticketList,
  isFeatured = false,
  ratingAverage = 4.5,
  ratingCount = 12,
}) {
  const ticketTypes = tiers(startDate, ticketList);
  return {
    organizerSlug,
    title,
    slug,
    description,
    category,
    tags,
    coverImageUrl: image(imageId),
    venue,
    startDate,
    endDate: new Date(startDate.getTime() + durationHours * HOUR),
    timezone: 'Asia/Kolkata',
    ticketTypes,
    status: EVENT_STATUSES.PUBLISHED,
    publishedAt: now,
    isFeatured,
    ratingAverage,
    ratingCount,
    totalSold: ticketTypes.reduce((sum, tier) => sum + tier.quantitySold, 0),
  };
}

const EVENTS = [
  buildEvent({
    slug: 'neon-nights-indie-music-festival',
    title: 'Neon Nights: Indie Music Festival',
    description:
      'Two stages, ten independent bands and a late-night food yard. Come early for the acoustic sessions and stay for the headline set under the lights.',
    category: 'MUSIC',
    tags: ['live music', 'festival', 'indie'],
    imageId: '1493225457124-a3eb161ffa5f',
    venue: {
      name: 'Palace Grounds',
      addressLine: 'Jayamahal Road, Vasanth Nagar',
      city: 'Bengaluru',
      state: 'Karnataka',
      country: 'India',
    },
    startDate: at(6, 13, 30),
    durationHours: 5,
    organizerSlug: 'nova-live',
    isFeatured: true,
    ratingAverage: 4.7,
    ratingCount: 42,
    ticketList: [
      ['General Admission', 'Standing access to both stages', 149900, 600, 214],
      ['VIP Lounge', 'Front lawn access, seating and priority entry', 349900, 80, 31, 4],
    ],
  }),
  buildEvent({
    slug: 'bollywood-retro-live-mumbai',
    title: 'Bollywood Retro Live: Mumbai',
    description:
      'A live orchestra plays the golden hits of the 70s, 80s and 90s. Dance floor open all evening with a bar and snacks counter.',
    category: 'MUSIC',
    tags: ['bollywood', 'retro', 'orchestra'],
    imageId: '1514525253161-7a46d19cd819',
    venue: {
      name: 'Jio World Garden',
      addressLine: 'Bandra Kurla Complex',
      city: 'Mumbai',
      state: 'Maharashtra',
      country: 'India',
    },
    startDate: at(13, 14),
    durationHours: 4,
    organizerSlug: 'metro-events-co',
    ratingAverage: 4.4,
    ratingCount: 28,
    ticketList: [
      ['Silver', 'Standing zone', 99900, 500, 126],
      ['Gold Table', 'Reserved table for four near the stage', 249900, 60, 12, 2],
    ],
  }),
  buildEvent({
    slug: 'ai-builders-summit-2027',
    title: 'AI Builders Summit 2027',
    description:
      'A full-day summit for engineers and product teams building with AI. Talks, live demos, hands-on labs and a hiring mixer.',
    category: 'TECH',
    tags: ['ai', 'conference', 'developers'],
    imageId: '1540575467063-178a50c2df87',
    venue: {
      name: 'HITEC City Convention Centre',
      addressLine: 'Madhapur',
      city: 'Hyderabad',
      state: 'Telangana',
      country: 'India',
    },
    startDate: at(21, 4),
    durationHours: 9,
    organizerSlug: 'nova-live',
    isFeatured: true,
    ratingAverage: 4.6,
    ratingCount: 19,
    ticketList: [
      ['Conference Pass', 'All talks, demos and lunch', 250000, 300, 88],
      ['Builder Pass', 'Conference pass plus hands-on workshop lab', 699900, 80, 24, 4],
    ],
  }),
  buildEvent({
    slug: 'cloud-devops-bootcamp-pune',
    title: 'Cloud & DevOps Bootcamp',
    description:
      'Hands-on training on containers, CI pipelines and cloud deployment. Bring a laptop; access to lab environments is included.',
    category: 'TECH',
    tags: ['cloud', 'devops', 'workshop'],
    imageId: '1518770660439-4636190af475',
    venue: {
      name: 'Kalyani Nagar Tech Hub',
      addressLine: 'Nagar Road',
      city: 'Pune',
      state: 'Maharashtra',
      country: 'India',
    },
    startDate: at(33, 4),
    durationHours: 7,
    organizerSlug: 'metro-events-co',
    ratingAverage: 4.5,
    ratingCount: 10,
    ticketList: [
      ['Online Track', 'Live stream and lab guides', 49900, 400, 65],
      ['In-Person Lab', 'On-site seat with mentor support', 199900, 60, 18, 3],
    ],
  }),
  buildEvent({
    slug: 'laugh-out-loud-stand-up-night',
    title: 'Laugh Out Loud: Stand-Up Night',
    description:
      'Five comedians, one stage and zero filters. A sharp, fast night of new material with an intimate after-party for the crowd.',
    category: 'COMEDY',
    tags: ['stand-up', 'comedy', 'nightlife'],
    imageId: '1478737270239-2f02b77fc618',
    venue: {
      name: 'The Laugh Loft',
      addressLine: 'Linking Road, Bandra West',
      city: 'Mumbai',
      state: 'Maharashtra',
      country: 'India',
    },
    startDate: at(9, 14, 30),
    durationHours: 2,
    organizerSlug: 'metro-events-co',
    ratingAverage: 4.8,
    ratingCount: 34,
    ticketList: [
      ['General', 'Open seating', 49900, 120, 57],
      ['Front Row', 'First two rows with a free drink', 129900, 15, 15, 2],
    ],
  }),
  buildEvent({
    slug: 'street-food-carnival-delhi',
    title: 'Street Food Carnival',
    description:
      'Forty stalls from every corner of India, live cooking counters and family games. Free entry for all; tasting passes unlock chef specials.',
    category: 'FOOD',
    tags: ['street food', 'family', 'carnival'],
    imageId: '1504674900247-0877df9cc836',
    venue: {
      name: 'Riverfront Park',
      addressLine: 'Ring Road, ITO',
      city: 'Delhi',
      state: 'Delhi',
      country: 'India',
    },
    startDate: at(15, 6),
    durationHours: 9,
    organizerSlug: 'nova-live',
    isFeatured: true,
    ratingAverage: 4.3,
    ratingCount: 21,
    ticketList: [
      ['Free Entry', 'Walk-in entry for one person', 0, 2000, 640],
      ['Tasting Pass', 'Twelve tasting coupons and priority counters', 29900, 300, 74],
    ],
  }),
  buildEvent({
    slug: 'chefs-table-dinner-goa',
    title: "Farm to Table: Chef's Table Dinner",
    description:
      'A seven-course seasonal menu served on a beachfront lawn. Local produce, Goan spices and a paired mocktail flight.',
    category: 'FOOD',
    tags: ['fine dining', 'chef table', 'goa'],
    imageId: '1555939594-58d7cb561ad1',
    venue: {
      name: 'Casa Palms Lawn',
      addressLine: 'Ashwem Beach Road',
      city: 'Goa',
      state: 'Goa',
      country: 'India',
    },
    startDate: at(40, 13),
    durationHours: 3,
    organizerSlug: 'metro-events-co',
    ratingAverage: 4.9,
    ratingCount: 9,
    ticketList: [
      ['Chef Table Seat', 'Seven-course dinner with welcome drink', 450000, 24, 8, 4],
    ],
  }),
  buildEvent({
    slug: 'sunrise-half-marathon-pune',
    title: 'Sunrise Half Marathon',
    description:
      'Run a certified half marathon, 10K or 5K route through the city before the heat. Timing chip, hydration points and finisher medal included.',
    category: 'SPORTS',
    tags: ['running', 'marathon', 'fitness'],
    imageId: '1461896836934-ffe607ba8211',
    venue: {
      name: 'Pune University Track',
      addressLine: 'Ganeshkhind Road',
      city: 'Pune',
      state: 'Maharashtra',
      country: 'India',
    },
    startDate: at(45, 0, 30),
    durationHours: 5,
    organizerSlug: 'nova-live',
    ratingAverage: 4.5,
    ratingCount: 16,
    ticketList: [
      ['10K Run', 'Timing chip and refreshments', 89900, 800, 190],
      ['Half Marathon', 'Timing chip, jersey and medal', 149900, 500, 133],
    ],
  }),
  buildEvent({
    slug: 'india-australia-fan-park-chennai',
    title: 'India vs Australia: Fan Park Screening',
    description:
      'Watch the match on a giant screen with a packed crowd, live commentary and cricket trivia between innings. Seats are limited.',
    category: 'SPORTS',
    tags: ['cricket', 'screening', 'fan park'],
    imageId: '1540747913346-19e32dc3e97e',
    venue: {
      name: 'Marina Grounds',
      addressLine: 'Kamarajar Salai',
      city: 'Chennai',
      state: 'Tamil Nadu',
      country: 'India',
    },
    startDate: at(11, 12, 30),
    durationHours: 5,
    organizerSlug: 'metro-events-co',
    isFeatured: true,
    ratingAverage: 4.6,
    ratingCount: 27,
    ticketList: [
      ['Stand', 'Open standing area', 19900, 900, 310],
      ['Recliner', 'Front recliner with snacks', 59900, 120, 44],
    ],
  }),
  buildEvent({
    slug: 'modern-art-mural-walk-kolkata',
    title: 'Modern Art & Mural Walk',
    description:
      'A guided walk through the city’s street murals and independent galleries. Ends with a short printmaking demo and chai.',
    category: 'ARTS',
    tags: ['art walk', 'murals', 'gallery'],
    imageId: '1513364776144-60967b0f800f',
    venue: {
      name: 'Park Street Gallery Lane',
      addressLine: 'Park Street',
      city: 'Kolkata',
      state: 'West Bengal',
      country: 'India',
    },
    startDate: at(18, 6),
    durationHours: 3,
    organizerSlug: 'nova-live',
    ratingAverage: 4.4,
    ratingCount: 11,
    ticketList: [
      ['Walk Only', 'Guided walk and gallery entry', 35000, 40, 17],
      ['Walk + Workshop', 'Walk plus printmaking demo', 75000, 20, 9],
    ],
  }),
  buildEvent({
    slug: 'theatre-under-the-stars-jaipur',
    title: 'Theatre Under the Stars: Romeo & Juliet',
    description:
      'An open-air evening performance of the classic love story with live music. Bring a light jacket; seating opens one hour early.',
    category: 'ARTS',
    tags: ['theatre', 'open air', 'classic'],
    imageId: '1531058020387-3be344556be6',
    venue: {
      name: 'Jawahar Kala Kendra Amphitheatre',
      addressLine: 'Jawaharlal Nehru Marg',
      city: 'Jaipur',
      state: 'Rajasthan',
      country: 'India',
    },
    startDate: at(27, 13, 30),
    durationHours: 2,
    organizerSlug: 'metro-events-co',
    isFeatured: true,
    ratingAverage: 4.7,
    ratingCount: 14,
    ticketList: [
      ['Balcony', 'Elevated open-air seating', 70000, 150, 52],
      ['Dress Circle', 'Front rows with cushioned seats', 180000, 60, 21, 4],
    ],
  }),
  buildEvent({
    slug: 'founders-pitch-networking-night',
    title: "Founders' Pitch & Networking Night",
    description:
      'Early-stage founders pitch to a panel of operators and investors, followed by open networking. Dinner and a demo table are included.',
    category: 'BUSINESS',
    tags: ['startup', 'pitch', 'networking'],
    imageId: '1556761175-b413da4baf72',
    venue: {
      name: 'WeWork Galaxy',
      addressLine: 'Residency Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      country: 'India',
    },
    startDate: at(8, 12),
    durationHours: 4,
    organizerSlug: 'nova-live',
    ratingAverage: 4.2,
    ratingCount: 8,
    ticketList: [
      ['Attendee', 'Pitch session and networking', 59900, 120, 46],
      ['Demo Table', 'Share a table for your product', 149900, 15, 5, 1],
    ],
  }),
  buildEvent({
    slug: 'creative-writing-masterclass',
    title: 'Creative Writing Masterclass',
    description:
      'A practical workshop on short stories, character and voice, led by a published author. Includes writing prompts and feedback time.',
    category: 'EDUCATION',
    tags: ['writing', 'workshop', 'literature'],
    imageId: '1503676260728-1c00da094a0b',
    venue: {
      name: 'Sanskar Kendra Library',
      addressLine: 'Paladi',
      city: 'Ahmedabad',
      state: 'Gujarat',
      country: 'India',
    },
    startDate: at(25, 5),
    durationHours: 4,
    organizerSlug: 'metro-events-co',
    ratingAverage: 4.6,
    ratingCount: 13,
    ticketList: [
      ['Standard', 'Workshop and writing workbook', 120000, 60, 22],
      ['Feedback Seat', 'Workshop plus one-to-one manuscript review', 200000, 15, 6, 2],
    ],
  }),
  buildEvent({
    slug: 'community-plant-drive-chandigarh',
    title: 'Community Clean-Up & Plant Drive',
    description:
      'Join neighbours to clean up the lakefront and plant 300 native saplings. Gloves, tools and refreshments are provided on site.',
    category: 'COMMUNITY',
    tags: ['volunteer', 'plant drive', 'community'],
    imageId: '1511632765486-a01980e01a18',
    venue: {
      name: 'Sukhna Lake Promenade',
      addressLine: 'Lake Road, Sector 1',
      city: 'Chandigarh',
      state: 'Chandigarh',
      country: 'India',
    },
    startDate: at(5, 1, 30),
    durationHours: 4,
    organizerSlug: 'metro-events-co',
    ratingAverage: 4.9,
    ratingCount: 17,
    ticketList: [
      ['Volunteer', 'Free entry, tools and gloves included', 0, 250, 83],
      ['Gardening Kit', 'Entry plus a take-home sapling and kit', 14900, 100, 26, 4],
    ],
  }),
  buildEvent({
    slug: 'sunset-yoga-by-the-lake',
    title: 'Sunset Yoga by the Lake',
    description:
      'A slow vinyasa session by the water with guided breathing. Suitable for all levels; bring a mat and water bottle.',
    category: 'OTHER',
    tags: ['yoga', 'wellness', 'sunset'],
    imageId: '1544367567-0f2fcb009e0b',
    venue: {
      name: 'Gomti Riverfront Park',
      addressLine: 'Riverfront Road',
      city: 'Lucknow',
      state: 'Uttar Pradesh',
      country: 'India',
    },
    startDate: at(4, 12, 30),
    durationHours: 2,
    organizerSlug: 'nova-live',
    ratingAverage: 4.7,
    ratingCount: 7,
    ticketList: [
      ['Mat Session', 'One sunset session with instructor', 25000, 80, 30, 2],
    ],
  }),
];

const ORGANIZERS = [
  {
    slug: 'nova-live',
    organizationName: 'Nova Live',
    name: 'Omar Organizer',
    email: 'organizer@booktora.test',
    password: 'OrganizerPass1234',
    bio: 'Live music, technology and community events across India.',
    website: 'https://nova-live.example.com',
    contactEmail: 'hello@nova-live.example.com',
    contactPhone: '+919800000001',
  },
  {
    slug: 'metro-events-co',
    organizationName: 'Metro Events Co',
    name: 'Meera Menon',
    email: 'events@booktora.test',
    password: 'OrganizerPass1234',
    bio: 'Food, theatre, sport and city culture events in metro cities.',
    website: 'https://metro-events.example.com',
    contactEmail: 'hello@metro-events.example.com',
    contactPhone: '+919800000002',
  },
];

async function ensureOrganizer(def) {
  let organizer = await Organizer.findOne({ slug: def.slug });
  if (organizer) return { organizer, created: false };

  let user = await User.findOne({ email: def.email });
  if (!user) {
    user = await User.create({
      name: def.name,
      email: def.email,
      passwordHash: await bcrypt.hash(def.password, env.BCRYPT_ROUNDS),
      role: USER_ROLES.ORGANIZER,
      isEmailVerified: true,
      phone: def.contactPhone,
    });
  } else if (user.role === USER_ROLES.USER) {
    user.role = USER_ROLES.ORGANIZER;
    await user.save();
  }

  organizer = await Organizer.create({
    userId: user._id,
    organizationName: def.organizationName,
    slug: def.slug,
    bio: def.bio,
    website: def.website,
    contactEmail: def.contactEmail,
    contactPhone: def.contactPhone,
    status: ORGANIZER_STATUSES.APPROVED,
    approvedBy: user._id,
    approvedAt: new Date(),
  });
  return { organizer, created: true };
}

async function upsertEvent(def, organizer) {
  const { organizerSlug: _organizerSlug, ...fields } = def;
  const existing = await Event.findOne({ slug: def.slug });
  const nextTiers = fields.ticketTypes.map((tier) => {
    const old = existing?.ticketTypes?.find(
      (item) => item.name.toLowerCase() === tier.name.toLowerCase()
    );
    if (old) {
      // Keep the tier id and current sales so existing bookings stay consistent.
      return {
        _id: old._id,
        ...tier,
        quantitySold: Math.min(old.quantitySold || 0, tier.quantityTotal),
      };
    }
    return tier;
  });
  if (existing && existing.ticketTypes) {
    for (const old of existing.ticketTypes) {
      if (!nextTiers.some((tier) => String(tier._id) === String(old._id))) {
        nextTiers.push({ _id: old._id, ...old.toObject() });
      }
    }
  }
  const totalSold = nextTiers.reduce((sum, tier) => sum + (tier.quantitySold || 0), 0);

  const data = {
    ...fields,
    organizerId: organizer._id,
    ticketTypes: nextTiers,
    totalSold,
    publishedAt: existing?.publishedAt ?? fields.publishedAt,
  };

  if (!existing) {
    const created = await Event.create(data);
    return { event: created, action: 'created' };
  }
  existing.set(data);
  await existing.save();
  return { event: existing, action: 'updated' };
}

async function main() {
  await mongoose.connect(mongoUri);
  const organizerBySlug = new Map();

  let organizersCreated = 0;
  for (const def of ORGANIZERS) {
    const { organizer, created } = await ensureOrganizer(def);
    organizerBySlug.set(def.slug, organizer);
    if (created) organizersCreated += 1;
  }

  let created = 0;
  let updated = 0;
  for (const def of EVENTS) {
    const organizer = organizerBySlug.get(def.organizerSlug);
    if (!organizer) throw new Error(`Missing organizer for ${def.slug}`);
    const result = await upsertEvent(def, organizer);
    if (result.action === 'created') created += 1;
    else updated += 1;
  }

  const visibleFilter = { status: EVENT_STATUSES.PUBLISHED, startDate: { $gt: new Date() } };
  const totals = {
    eventsInDatabase: await Event.countDocuments({}),
    visiblePublishedEvents: await Event.countDocuments(visibleFilter),
    organizersInDatabase: await Organizer.countDocuments({}),
  };

  console.log('BOOKTORA development seed complete');
  console.log(`Database: ${mongoUri}`);
  console.log(`Organizers created: ${organizersCreated}`);
  console.log(`Events created: ${created}, Events updated: ${updated}`);
  console.log(`Events in database: ${totals.eventsInDatabase}`);
  console.log(`Published upcoming events visible on the website: ${totals.visiblePublishedEvents}`);
  console.log(`Organizers in database: ${totals.organizersInDatabase}`);
  console.log('Organizer logins (development only): organizer@booktora.test / OrganizerPass1234, events@booktora.test / OrganizerPass1234');

  await mongoose.disconnect();
}

try {
  await main();
} catch (error) {
  console.error('Seed failed:', error instanceof Error ? error.message : error);
  try {
    await mongoose.disconnect();
  } catch {
    // ignore disconnect errors
  }
  process.exit(1);
}
