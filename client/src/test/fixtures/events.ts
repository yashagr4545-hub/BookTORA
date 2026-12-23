import type { PaginationMeta } from '@/types/api';
import type {
  EventCategory,
  EventDetails,
  EventQueryParams,
  EventSort,
  EventSummary,
  OrganizerSummary,
  TicketType,
} from '@/types/event';

/**
 * TEST FIXTURES ONLY.
 *
 * These events are used by frontend unit tests to mock the event service.
 * The application itself never imports this file; all runtime event data
 * comes from the BOOKTORA API.
 */

const ORGANIZERS: Record<string, OrganizerSummary & { bio: string }> = {
  novaLive: {
    organizationName: 'Nova Live',
    slug: 'nova-live',
    bio: 'Independent music promoter bringing arena tours and intimate live shows to cities across India.',
  },
  echoes: {
    organizationName: 'Echoes Collective',
    slug: 'echoes-collective',
    bio: 'A community of indie artists and producers curating atmospheric nights for music lovers.',
  },
  futurestack: {
    organizationName: 'FutureStack Labs',
    slug: 'futurestack-labs',
    bio: 'Engineers and product builders running practical conferences and hands-on workshops.',
  },
  foundersTable: {
    organizationName: "Founders' Table",
    slug: 'founders-table',
    bio: 'A network for founders, operators and investors to share candid lessons over real conversations.',
  },
  runCity: {
    organizationName: 'RunCity India',
    slug: 'runcity-india',
    bio: 'Organising safe, inclusive road races and fan experiences in major Indian cities.',
  },
  canvasHouse: {
    organizationName: 'Canvas House',
    slug: 'canvas-house',
    bio: 'Contemporary art space championing emerging artists, theatre and public installations.',
  },
  spiceRoute: {
    organizationName: 'Spice Route Events',
    slug: 'spice-route-events',
    bio: 'Food festivals and street-food journeys that celebrate regional kitchens and local chefs.',
  },
  laughTrack: {
    organizationName: 'Laugh Track Live',
    slug: 'laugh-track-live',
    bio: 'Stand-up comedy producers giving new voices and touring headliners the same stage.',
  },
  makerSchool: {
    organizationName: 'MakerSchool',
    slug: 'makerschool',
    bio: 'Workshops for curious adults who learn best by making, writing and discussing.',
  },
  greenPark: {
    organizationName: 'GreenPark Collective',
    slug: 'greenpark-collective',
    bio: 'Neighbourhood volunteers hosting inclusive, low-waste community celebrations.',
  },
  sundown: {
    organizationName: 'Sundown Social',
    slug: 'sundown-social',
    bio: 'Curating relaxed sunset gatherings, rooftop sessions and lakeside evenings.',
  },
};

// Only eight local images are kept for the whole public site and reused here.
const GALLERY_BY_CATEGORY: Record<EventCategory, string[]> = {
  MUSIC: ['/images/music.jpg', '/images/hero.jpg'],
  TECH: ['/images/tech.jpg', '/images/business.jpg'],
  BUSINESS: ['/images/business.jpg', '/images/tech.jpg'],
  SPORTS: ['/images/sports.jpg', '/images/community.jpg'],
  ARTS: ['/images/arts.jpg', '/images/hero.jpg'],
  FOOD: ['/images/food.jpg', '/images/community.jpg'],
  COMEDY: ['/images/arts.jpg', '/images/hero.jpg'],
  EDUCATION: ['/images/tech.jpg', '/images/business.jpg'],
  COMMUNITY: ['/images/community.jpg', '/images/hero.jpg'],
  OTHER: ['/images/hero.jpg', '/images/community.jpg'],
};

interface TicketSeed {
  name: string;
  price: number;
  quantityTotal: number;
  quantitySold?: number;
  maxPerBooking?: number;
  description?: string;
}

interface EventSeed {
  id: string;
  title: string;
  slug: string;
  category: EventCategory;
  description: string;
  coverImageUrl: string;
  tags: string[];
  venue: {
    name: string;
    addressLine: string;
    city: string;
    state: string;
  };
  startDate: string;
  endDate: string;
  organizer: keyof typeof ORGANIZERS;
  tickets: TicketSeed[];
  ratingAverage: number;
  ratingCount: number;
  isFeatured?: boolean;
  createdAt: string;
}

function createEvent(seed: EventSeed): EventDetails {
  const startMs = new Date(seed.startDate).getTime();
  const salesStartAt = '2026-12-01T00:00:00.000Z';
  const salesEndAt = new Date(startMs - 6 * 60 * 60 * 1000).toISOString();

  const ticketTypes: TicketType[] = seed.tickets.map((ticket, index) => {
    const quantitySold = ticket.quantitySold ?? Math.min(ticket.quantityTotal, 12 + index * 9);
    return {
      _id: `${seed.id}t${String(index + 1).padStart(2, '0')}`,
      name: ticket.name,
      description: ticket.description,
      price: ticket.price,
      currency: 'INR',
      maxPerBooking: ticket.maxPerBooking ?? 6,
      salesStartAt,
      salesEndAt,
      isActive: true,
      available: Math.max(0, ticket.quantityTotal - quantitySold),
    };
  });

  const prices = ticketTypes.map((ticket) => ticket.price);
  const isSoldOut = ticketTypes.every((ticket) => !ticket.isActive || ticket.available <= 0);
  const organizer = ORGANIZERS[seed.organizer];
  const gallery = GALLERY_BY_CATEGORY[seed.category].filter(
    (url) => url !== seed.coverImageUrl
  );

  return {
    _id: seed.id,
    title: seed.title,
    slug: seed.slug,
    category: seed.category,
    description: seed.description,
    tags: seed.tags,
    coverImageUrl: seed.coverImageUrl,
    galleryImageUrls: gallery,
    venue: {
      ...seed.venue,
      country: 'India',
    },
    isOnline: false,
    startDate: seed.startDate,
    endDate: seed.endDate,
    timezone: 'Asia/Kolkata',
    ticketTypes,
    status: 'PUBLISHED',
    minPrice: Math.min(...prices),
    maxPrice: Math.max(...prices),
    currency: 'INR',
    isSoldOut,
    ratingAverage: seed.ratingAverage,
    ratingCount: seed.ratingCount,
    isFeatured: Boolean(seed.isFeatured),
    organizer,
    createdAt: seed.createdAt,
  };
}

const seeds: EventSeed[] = [
  {
    id: '665f00000000000000000001',
    title: 'Sunburn Arena 2027',
    slug: 'sunburn-arena-2027',
    category: 'MUSIC',
    description:
      'A full-day music experience with headline DJs, live electronica acts and immersive light stages. Expect a curated food court, chill-out zones and seamless entry for every ticket tier. Gates open two hours before the first set.',
    coverImageUrl: '/images/music.jpg',
    tags: ['music', 'festival', 'electronic', 'nightlife'],
    venue: {
      name: 'Jio World Garden',
      addressLine: 'Bandra Kurla Complex',
      city: 'Mumbai',
      state: 'Maharashtra',
    },
    startDate: '2027-01-16T13:30:00.000Z',
    endDate: '2027-01-16T20:00:00.000Z',
    organizer: 'novaLive',
    tickets: [
      { name: 'General Admission', price: 149900, quantityTotal: 500, maxPerBooking: 6, description: 'Standing access to all main stages.' },
      { name: 'Gold Zone', price: 299900, quantityTotal: 180, maxPerBooking: 4, description: 'Dedicated viewing area near the main stage.' },
      { name: 'Backstage Lounge', price: 499900, quantityTotal: 40, maxPerBooking: 2, description: 'Lounge access, priority entry and complimentary refreshments.' },
    ],
    ratingAverage: 4.7,
    ratingCount: 128,
    isFeatured: true,
    createdAt: '2026-12-01T09:00:00.000Z',
  },
  {
    id: '665f00000000000000000002',
    title: 'Echoes Indie Nights',
    slug: 'echoes-indie-nights',
    category: 'MUSIC',
    description:
      'An intimate evening with four independent bands from across the country. Expect acoustic sets, a vinyl corner and a short artist meet-and-greet after the show. Limited seating keeps every seat close to the stage.',
    coverImageUrl: '/images/music.jpg',
    tags: ['music', 'indie', 'live band', 'acoustic'],
    venue: {
      name: 'The Humming Tree',
      addressLine: 'Indiranagar',
      city: 'Bengaluru',
      state: 'Karnataka',
    },
    startDate: '2027-02-06T13:00:00.000Z',
    endDate: '2027-02-06T17:00:00.000Z',
    organizer: 'echoes',
    tickets: [
      { name: 'Early Bird', price: 79900, quantityTotal: 100, quantitySold: 100, maxPerBooking: 4, description: 'Limited first-release seating.' },
      { name: 'Standard', price: 149900, quantityTotal: 140, maxPerBooking: 6, description: 'Reserved seating for the full evening.' },
    ],
    ratingAverage: 4.5,
    ratingCount: 64,
    createdAt: '2026-12-02T10:15:00.000Z',
  },
  {
    id: '665f00000000000000000003',
    title: 'FutureStack Summit 2027',
    slug: 'futurestack-summit-2027',
    category: 'TECH',
    description:
      'Two days of practical talks on AI systems, developer tooling and product engineering. Hear from builders shipping at scale, join hands-on labs and meet a community of engineers and product leaders. Lunch and conference kit included.',
    coverImageUrl: '/images/tech.jpg',
    tags: ['tech', 'conference', 'ai', 'developers'],
    venue: {
      name: 'Bengaluru International Exhibition Centre',
      addressLine: 'BIEC, Rajajinagar',
      city: 'Bengaluru',
      state: 'Karnataka',
    },
    startDate: '2027-02-20T04:00:00.000Z',
    endDate: '2027-02-21T12:30:00.000Z',
    organizer: 'futurestack',
    tickets: [
      { name: 'Community Pass', price: 249900, quantityTotal: 400, maxPerBooking: 4, description: 'Both days of talks and expo access.' },
      { name: 'Pro Pass', price: 599900, quantityTotal: 120, maxPerBooking: 2, description: 'Talks, hands-on labs and speaker sessions.' },
    ],
    ratingAverage: 4.8,
    ratingCount: 91,
    isFeatured: true,
    createdAt: '2026-12-03T08:30:00.000Z',
  },
  {
    id: '665f00000000000000000004',
    title: 'AI & Product Builder Workshop',
    slug: 'ai-product-builder-workshop',
    category: 'TECH',
    description:
      'A hands-on workshop for product managers and engineers who want to prototype with modern AI APIs. Bring a laptop and leave with a working demo, an evaluation checklist and a clear path to production.',
    coverImageUrl: '/images/tech.jpg',
    tags: ['tech', 'workshop', 'product', 'ai'],
    venue: {
      name: 'T-Hub',
      addressLine: 'Raidurg, HITEC City',
      city: 'Hyderabad',
      state: 'Telangana',
    },
    startDate: '2027-03-13T04:30:00.000Z',
    endDate: '2027-03-13T11:30:00.000Z',
    organizer: 'futurestack',
    tickets: [
      { name: 'Workshop Seat', price: 99900, quantityTotal: 80, maxPerBooking: 2, description: 'Full-day workshop with materials.' },
      { name: 'Team Seat', price: 199900, quantityTotal: 30, maxPerBooking: 2, description: 'Workshop seat plus a review session for your team.' },
    ],
    ratingAverage: 4.6,
    ratingCount: 37,
    createdAt: '2026-12-04T11:00:00.000Z',
  },
  {
    id: '665f00000000000000000005',
    title: "Founders' Table Business Summit",
    slug: 'founders-table-business-summit',
    category: 'BUSINESS',
    description:
      'An honest half-day summit on building durable companies in India. Founders and operators share what worked, what failed and what they would do differently. Includes curated networking tables and an investor connect session.',
    coverImageUrl: '/images/business.jpg',
    tags: ['business', 'startup', 'networking', 'founders'],
    venue: {
      name: 'The St. Regis',
      addressLine: 'Lower Parel',
      city: 'Mumbai',
      state: 'Maharashtra',
    },
    startDate: '2027-03-05T04:30:00.000Z',
    endDate: '2027-03-05T11:30:00.000Z',
    organizer: 'foundersTable',
    tickets: [
      { name: 'Standard', price: 349900, quantityTotal: 220, maxPerBooking: 4, description: 'Summit access and networking lunch.' },
      { name: 'Founder Circle', price: 749900, quantityTotal: 50, maxPerBooking: 2, description: 'Front-row seating and small-group roundtables.' },
    ],
    ratingAverage: 4.6,
    ratingCount: 52,
    isFeatured: true,
    createdAt: '2026-12-05T12:00:00.000Z',
  },
  {
    id: '665f00000000000000000006',
    title: 'Startup Pitch Night',
    slug: 'startup-pitch-night',
    category: 'BUSINESS',
    description:
      'Six early-stage teams pitch live to a panel of operators and investors, followed by open networking. Free community entry is available, with a limited number of reserved front-row seats for serious networkers.',
    coverImageUrl: '/images/business.jpg',
    tags: ['business', 'pitch', 'startup', 'networking'],
    venue: {
      name: 'WeWork Futura',
      addressLine: 'Magarpatta City',
      city: 'Pune',
      state: 'Maharashtra',
    },
    startDate: '2027-01-29T12:30:00.000Z',
    endDate: '2027-01-29T16:00:00.000Z',
    organizer: 'foundersTable',
    tickets: [
      { name: 'Community Entry', price: 0, quantityTotal: 150, maxPerBooking: 4, description: 'Free standing entry, first come first served.' },
      { name: 'Front Row', price: 49900, quantityTotal: 40, maxPerBooking: 2, description: 'Reserved front-row seat and priority questions.' },
    ],
    ratingAverage: 4.4,
    ratingCount: 29,
    createdAt: '2026-12-06T09:45:00.000Z',
  },
  {
    id: '665f00000000000000000007',
    title: 'City Marathon Expo 2027',
    slug: 'city-marathon-expo-2027',
    category: 'SPORTS',
    description:
      'The official expo and bib collection for the city marathon weekend. Meet running clubs, try gear, join warm-up clinics and collect your race kit without the race-day rush. Open to runners and supporters.',
    coverImageUrl: '/images/sports.jpg',
    tags: ['sports', 'running', 'marathon', 'expo'],
    venue: {
      name: 'Major Dhyan Chand National Stadium',
      addressLine: 'India Gate',
      city: 'Delhi',
      state: 'Delhi',
    },
    startDate: '2027-02-14T03:30:00.000Z',
    endDate: '2027-02-14T12:30:00.000Z',
    organizer: 'runCity',
    tickets: [
      { name: '5K Runner', price: 60000, quantityTotal: 600, maxPerBooking: 2, description: 'Entry to the 5K category with timing chip.' },
      { name: '10K Runner', price: 90000, quantityTotal: 500, maxPerBooking: 2, description: 'Entry to the 10K category with timing chip.' },
      { name: 'Half Marathon', price: 150000, quantityTotal: 300, quantitySold: 300, maxPerBooking: 1, description: 'Half marathon entry, sold out.' },
    ],
    ratingAverage: 4.5,
    ratingCount: 74,
    createdAt: '2026-12-07T07:20:00.000Z',
  },
  {
    id: '665f00000000000000000008',
    title: 'Courtside Finals Night',
    slug: 'courtside-finals-night',
    category: 'SPORTS',
    description:
      'Watch the season finale live with courtside seating, fan zones and a half-time skills challenge. A high-energy night for basketball fans, with food stalls and merchandise counters inside the arena.',
    coverImageUrl: '/images/sports.jpg',
    tags: ['sports', 'basketball', 'finals', 'fan night'],
    venue: {
      name: 'Kanteerava Indoor Stadium',
      addressLine: 'Sampangi Rama Nagar',
      city: 'Bengaluru',
      state: 'Karnataka',
    },
    startDate: '2027-04-10T13:00:00.000Z',
    endDate: '2027-04-10T16:30:00.000Z',
    organizer: 'runCity',
    tickets: [
      { name: 'Upper Stand', price: 120000, quantityTotal: 500, maxPerBooking: 6, description: 'Elevated view of the full court.' },
      { name: 'Lower Stand', price: 250000, quantityTotal: 220, maxPerBooking: 4, description: 'Close to the action on the sidelines.' },
      { name: 'Courtside', price: 450000, quantityTotal: 60, maxPerBooking: 2, description: 'Premium courtside seats with refreshments.' },
    ],
    ratingAverage: 4.7,
    ratingCount: 58,
    createdAt: '2026-12-08T10:10:00.000Z',
  },
  {
    id: '665f00000000000000000009',
    title: 'Canvas & Light Art Show',
    slug: 'canvas-and-light-art-show',
    category: 'ARTS',
    description:
      'An evening exhibition of emerging painters, light installations and short film loops. Free general entry is available, and a guided curator walk gives a deeper look at the artists behind the works.',
    coverImageUrl: '/images/arts.jpg',
    tags: ['arts', 'exhibition', 'painting', 'culture'],
    venue: {
      name: 'Bikaner House',
      addressLine: 'Pandara Road',
      city: 'Delhi',
      state: 'Delhi',
    },
    startDate: '2027-01-23T09:00:00.000Z',
    endDate: '2027-01-23T15:00:00.000Z',
    organizer: 'canvasHouse',
    tickets: [
      { name: 'General Entry', price: 0, quantityTotal: 300, maxPerBooking: 6, description: 'Free entry to all open galleries.' },
      { name: 'Curator Walk', price: 35000, quantityTotal: 40, maxPerBooking: 2, description: 'Guided tour with the exhibition curator.' },
    ],
    ratingAverage: 4.4,
    ratingCount: 46,
    createdAt: '2026-12-09T13:30:00.000Z',
  },
  {
    id: '665f00000000000000000010',
    title: 'Rangmanch Theatre Festival',
    slug: 'rangmanch-theatre-festival',
    category: 'ARTS',
    description:
      'Three days of contemporary theatre from regional companies, followed by short conversations with the cast. The programme spans new writing, folk-inspired pieces and a family-friendly matinee.',
    coverImageUrl: '/images/arts.jpg',
    tags: ['arts', 'theatre', 'drama', 'festival'],
    venue: {
      name: 'Academy of Fine Arts',
      addressLine: 'Cathedral Road',
      city: 'Kolkata',
      state: 'West Bengal',
    },
    startDate: '2027-02-27T10:00:00.000Z',
    endDate: '2027-03-01T15:00:00.000Z',
    organizer: 'canvasHouse',
    tickets: [
      { name: 'Day Pass', price: 45000, quantityTotal: 200, maxPerBooking: 4, description: 'All performances on one day.' },
      { name: 'Festival Pass', price: 75000, quantityTotal: 100, maxPerBooking: 2, description: 'Access to all three days.' },
    ],
    ratingAverage: 4.5,
    ratingCount: 33,
    createdAt: '2026-12-10T11:40:00.000Z',
  },
  {
    id: '665f00000000000000000011',
    title: 'Taste of the City Food Fest',
    slug: 'taste-of-the-city-food-fest',
    category: 'FOOD',
    description:
      'A weekend celebration of local kitchens, street-food legends and home chefs. Your entry pass includes tasting coupons, live cooking sessions and access to the sunset music stage by the waterfront.',
    coverImageUrl: '/images/food.jpg',
    tags: ['food', 'festival', 'street food', 'weekend'],
    venue: {
      name: 'Mmrda Grounds',
      addressLine: 'Bandra East',
      city: 'Mumbai',
      state: 'Maharashtra',
    },
    startDate: '2027-03-20T06:30:00.000Z',
    endDate: '2027-03-21T15:30:00.000Z',
    organizer: 'spiceRoute',
    tickets: [
      { name: 'Day Entry', price: 29900, quantityTotal: 900, maxPerBooking: 6, description: 'Entry for one day with three tasting coupons.' },
      { name: 'Weekend Pass', price: 69900, quantityTotal: 400, maxPerBooking: 4, description: 'Both days of food, music and sessions.' },
    ],
    ratingAverage: 4.6,
    ratingCount: 112,
    isFeatured: true,
    createdAt: '2026-12-11T08:00:00.000Z',
  },
  {
    id: '665f00000000000000000012',
    title: 'Midnight Street Food Crawl',
    slug: 'midnight-street-food-crawl',
    category: 'FOOD',
    description:
      'Walk through old-city lanes with a local food guide and taste six signature street dishes. The crawl covers vegetarian and non-vegetarian options, with stories about the families behind each stall.',
    coverImageUrl: '/images/food.jpg',
    tags: ['food', 'street food', 'walking tour'],
    venue: {
      name: 'Manek Chowk',
      addressLine: 'Old City',
      city: 'Ahmedabad',
      state: 'Gujarat',
    },
    startDate: '2027-02-13T15:00:00.000Z',
    endDate: '2027-02-13T18:30:00.000Z',
    organizer: 'spiceRoute',
    tickets: [
      { name: 'Crawl Ticket', price: 89900, quantityTotal: 45, maxPerBooking: 4, description: 'Guided walk with six tastings.' },
    ],
    ratingAverage: 4.8,
    ratingCount: 41,
    createdAt: '2026-12-12T14:25:00.000Z',
  },
  {
    id: '665f00000000000000000013',
    title: 'Laugh Out Loud Comedy Night',
    slug: 'laugh-out-loud-comedy-night',
    category: 'COMEDY',
    description:
      'A line-up of touring stand-up comics plus two rising local voices. The show is suitable for ages 16 and above and includes a short interval between sets.',
    coverImageUrl: '/images/arts.jpg',
    tags: ['comedy', 'standup', 'nightlife'],
    venue: {
      name: 'That Comedy Club',
      addressLine: 'Koramangala',
      city: 'Bengaluru',
      state: 'Karnataka',
    },
    startDate: '2027-01-30T14:30:00.000Z',
    endDate: '2027-01-30T16:30:00.000Z',
    organizer: 'laughTrack',
    tickets: [
      { name: 'General', price: 59900, quantityTotal: 160, maxPerBooking: 6, description: 'Open seating on a first-come basis.' },
      { name: 'Front Table', price: 99900, quantityTotal: 40, maxPerBooking: 4, description: 'Table for two near the stage.' },
    ],
    ratingAverage: 4.6,
    ratingCount: 87,
    createdAt: '2026-12-13T16:10:00.000Z',
  },
  {
    id: '665f00000000000000000014',
    title: 'Open Mic & Improv Jam',
    slug: 'open-mic-and-improv-jam',
    category: 'COMEDY',
    description:
      'A relaxed open mic followed by improvised games where the audience suggests the scenes. All seats for this intimate show have been claimed; follow the organiser for the next edition.',
    coverImageUrl: '/images/arts.jpg',
    tags: ['comedy', 'improv', 'open mic'],
    venue: {
      name: 'The Box',
      addressLine: 'Kalyani Nagar',
      city: 'Pune',
      state: 'Maharashtra',
    },
    startDate: '2027-02-19T14:00:00.000Z',
    endDate: '2027-02-19T16:00:00.000Z',
    organizer: 'laughTrack',
    tickets: [
      { name: 'General', price: 29900, quantityTotal: 70, quantitySold: 70, maxPerBooking: 4, description: 'Open seating.' },
    ],
    ratingAverage: 4.3,
    ratingCount: 22,
    createdAt: '2026-12-14T09:00:00.000Z',
  },
  {
    id: '665f00000000000000000015',
    title: 'Design Thinking Bootcamp',
    slug: 'design-thinking-bootcamp',
    category: 'EDUCATION',
    description:
      'A practical one-day bootcamp on framing problems, running quick user interviews and testing ideas with low-fidelity prototypes. Designed for product, design and operations teams; no prior experience needed.',
    coverImageUrl: '/images/tech.jpg',
    tags: ['education', 'design', 'workshop', 'bootcamp'],
    venue: {
      name: 'T-Hub',
      addressLine: 'Raidurg, HITEC City',
      city: 'Hyderabad',
      state: 'Telangana',
    },
    startDate: '2027-02-07T04:30:00.000Z',
    endDate: '2027-02-07T12:00:00.000Z',
    organizer: 'makerSchool',
    tickets: [
      { name: 'Individual', price: 149900, quantityTotal: 70, maxPerBooking: 2, description: 'Bootcamp seat with workbook and lunch.' },
      { name: 'Pair Pass', price: 249900, quantityTotal: 25, maxPerBooking: 2, description: 'Two seats for colleagues from the same team.' },
    ],
    ratingAverage: 4.5,
    ratingCount: 26,
    createdAt: '2026-12-15T10:30:00.000Z',
  },
  {
    id: '665f00000000000000000016',
    title: 'Poetry & Storytelling Circle',
    slug: 'poetry-and-storytelling-circle',
    category: 'EDUCATION',
    description:
      'An open evening of poetry, short stories and oral history hosted in a restored haveli courtyard. Free entry with registration; bring a piece to share or simply listen.',
    coverImageUrl: '/images/tech.jpg',
    tags: ['education', 'poetry', 'storytelling', 'community'],
    venue: {
      name: 'Jawahar Kala Kendra',
      addressLine: 'Jawaharlal Nehru Marg',
      city: 'Jaipur',
      state: 'Rajasthan',
    },
    startDate: '2027-01-24T13:30:00.000Z',
    endDate: '2027-01-24T16:00:00.000Z',
    organizer: 'makerSchool',
    tickets: [
      { name: 'Open Entry', price: 0, quantityTotal: 120, maxPerBooking: 4, description: 'Free entry, register to reserve a seat.' },
    ],
    ratingAverage: 4.4,
    ratingCount: 18,
    createdAt: '2026-12-16T15:00:00.000Z',
  },
  {
    id: '665f00000000000000000017',
    title: 'Green Park Community Carnival',
    slug: 'green-park-community-carnival',
    category: 'COMMUNITY',
    description:
      'A low-waste neighbourhood carnival with street games, local craft stalls, a kids corner and community performances. Free entry for everyone, with an optional family pass that supports the volunteers.',
    coverImageUrl: '/images/community.jpg',
    tags: ['community', 'carnival', 'family', 'local'],
    venue: {
      name: 'Green Park Grounds',
      addressLine: 'Green Park',
      city: 'Delhi',
      state: 'Delhi',
    },
    startDate: '2027-03-28T07:30:00.000Z',
    endDate: '2027-03-28T14:30:00.000Z',
    organizer: 'greenPark',
    tickets: [
      { name: 'Free Entry', price: 0, quantityTotal: 1000, maxPerBooking: 6, description: 'Free entry to all open zones.' },
      { name: 'Family Pass', price: 49900, quantityTotal: 150, maxPerBooking: 2, description: 'Reserved picnic spot and activity kit for a family.' },
    ],
    ratingAverage: 4.5,
    ratingCount: 35,
    createdAt: '2026-12-17T08:20:00.000Z',
  },
  {
    id: '665f00000000000000000018',
    title: 'Lakeside Sunset Gathering',
    slug: 'lakeside-sunset-gathering',
    category: 'COMMUNITY',
    description:
      'A calm evening by the lake with acoustic sets, local storytelling and a shared sunset picnic. Bring a mat, meet neighbours from across the city and enjoy a plastic-free evening.',
    coverImageUrl: '/images/community.jpg',
    tags: ['community', 'sunset', 'picnic', 'music'],
    venue: {
      name: 'Miramar Beach Promenade',
      addressLine: 'Panaji',
      city: 'Goa',
      state: 'Goa',
    },
    startDate: '2027-02-21T11:00:00.000Z',
    endDate: '2027-02-21T15:00:00.000Z',
    organizer: 'sundown',
    tickets: [
      { name: 'Gathering Pass', price: 39900, quantityTotal: 180, maxPerBooking: 6, description: 'Entry, welcome drink and blanket space.' },
    ],
    ratingAverage: 4.7,
    ratingCount: 44,
    createdAt: '2026-12-18T12:00:00.000Z',
  },
];

export const SAMPLE_EVENTS: EventDetails[] = seeds.map(createEvent);

export function toEventSummary(event: EventDetails): EventSummary {
  return {
    _id: event._id,
    title: event.title,
    slug: event.slug,
    category: event.category,
    coverImageUrl: event.coverImageUrl,
    venue: event.venue,
    startDate: event.startDate,
    endDate: event.endDate,
    timezone: event.timezone,
    minPrice: event.minPrice,
    maxPrice: event.maxPrice,
    currency: event.currency,
    isSoldOut: event.isSoldOut,
    ratingAverage: event.ratingAverage,
    ratingCount: event.ratingCount,
    isFeatured: event.isFeatured,
    organizer: {
      organizationName: event.organizer.organizationName,
      slug: event.organizer.slug,
    },
  };
}

function matchesQuery(event: EventDetails, rawQuery: string): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;
  const haystack = [
    event.title,
    event.description,
    event.tags.join(' '),
    event.venue.name,
    event.venue.city,
    event.organizer.organizationName,
    event.category,
  ]
    .join(' ')
    .toLowerCase();
  return query.split(/\s+/).every((term) => haystack.includes(term));
}

function sortEvents(events: EventDetails[], sort: EventSort = 'startDate'): EventDetails[] {
  const copy = [...events];
  switch (sort) {
    case '-startDate':
      return copy.sort((a, b) => +new Date(b.startDate) - +new Date(a.startDate));
    case 'price':
      return copy.sort((a, b) => a.minPrice - b.minPrice || +new Date(a.startDate) - +new Date(b.startDate));
    case '-price':
      return copy.sort((a, b) => b.minPrice - a.minPrice || +new Date(a.startDate) - +new Date(b.startDate));
    case '-rating':
      return copy.sort(
        (a, b) =>
          b.ratingAverage - a.ratingAverage || b.ratingCount - a.ratingCount
      );
    case '-createdAt':
      return copy.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
    case 'startDate':
    default:
      return copy.sort((a, b) => +new Date(a.startDate) - +new Date(b.startDate));
  }
}

export interface SampleQueryResult {
  events: EventSummary[];
  meta: PaginationMeta;
}

/** Apply the same filter, sort and pagination rules as GET /api/events. */
export function querySampleEvents(params: EventQueryParams = {}): SampleQueryResult {
  const page = Number.isInteger(params.page) && (params.page ?? 0) >= 1 ? (params.page as number) : 1;
  const limit =
    Number.isInteger(params.limit) && (params.limit ?? 0) >= 1
      ? Math.min(params.limit as number, 100)
      : 12;

  let list = SAMPLE_EVENTS.filter((event) => event.status === 'PUBLISHED');

  if (params.q) list = list.filter((event) => matchesQuery(event, params.q as string));
  if (params.category) list = list.filter((event) => event.category === params.category);
  if (params.city) {
    const city = params.city.trim().toLowerCase();
    if (city) list = list.filter((event) => event.venue.city.toLowerCase() === city);
  }
  if (params.dateFrom) {
    const from = new Date(`${params.dateFrom}T00:00:00.000Z`).getTime();
    if (!Number.isNaN(from)) list = list.filter((event) => +new Date(event.startDate) >= from);
  }
  if (params.dateTo) {
    const to = new Date(`${params.dateTo}T23:59:59.999Z`).getTime();
    if (!Number.isNaN(to)) list = list.filter((event) => +new Date(event.startDate) <= to);
  }
  if (typeof params.priceMin === 'number') {
    list = list.filter((event) => event.minPrice >= (params.priceMin as number));
  }
  if (typeof params.priceMax === 'number') {
    list = list.filter((event) => event.minPrice <= (params.priceMax as number));
  }
  if (params.free) list = list.filter((event) => event.minPrice === 0);

  const sorted = sortEvents(list, params.sort);
  const total = sorted.length;
  const totalPages = Math.ceil(total / limit);
  const start = (page - 1) * limit;

  return {
    events: sorted.slice(start, start + limit).map(toEventSummary),
    meta: { page, limit, total, totalPages },
  };
}

export function findSampleEventBySlug(slug: string): EventDetails | undefined {
  const normalized = decodeURIComponent(slug).trim().toLowerCase();
  return SAMPLE_EVENTS.find(
    (event) => event.status === 'PUBLISHED' && event.slug.toLowerCase() === normalized
  );
}

export function getSampleFeaturedEvents(limit = 4): EventSummary[] {
  return sortEvents(
    SAMPLE_EVENTS.filter((event) => event.status === 'PUBLISHED' && event.isFeatured)
  )
    .slice(0, limit)
    .map(toEventSummary);
}

export function getSampleRelatedEvents(
  slug: string,
  category: EventCategory,
  limit = 3
): EventSummary[] {
  return sortEvents(
    SAMPLE_EVENTS.filter(
      (event) =>
        event.status === 'PUBLISHED' &&
        event.category === category &&
        event.slug !== slug
    )
  )
    .slice(0, limit)
    .map(toEventSummary);
}
