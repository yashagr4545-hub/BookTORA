import type { LucideIcon } from 'lucide-react';
import {
  Briefcase,
  Clapperboard,
  Cpu,
  Drama,
  GraduationCap,
  HeartHandshake,
  Music2,
  Palette,
  Trophy,
  UtensilsCrossed,
} from 'lucide-react';
import type { EventCategory } from '@/types/event';

export interface CategoryMeta {
  value: EventCategory;
  label: string;
  blurb: string;
  image: string;
  icon: LucideIcon;
}

export const CATEGORY_META: Record<EventCategory, CategoryMeta> = {
  MUSIC: {
    value: 'MUSIC',
    label: 'Music',
    blurb: 'Concerts, festivals and indie nights',
    image: '/images/music.jpg',
    icon: Music2,
  },
  TECH: {
    value: 'TECH',
    label: 'Tech',
    blurb: 'Summits, workshops and meetups',
    image: '/images/tech.jpg',
    icon: Cpu,
  },
  BUSINESS: {
    value: 'BUSINESS',
    label: 'Business',
    blurb: 'Conferences, pitch nights and networking',
    image: '/images/business.jpg',
    icon: Briefcase,
  },
  SPORTS: {
    value: 'SPORTS',
    label: 'Sports',
    blurb: 'Matches, marathons and fan nights',
    image: '/images/sports.jpg',
    icon: Trophy,
  },
  ARTS: {
    value: 'ARTS',
    label: 'Arts',
    blurb: 'Exhibitions, theatre and culture',
    image: '/images/arts.jpg',
    icon: Palette,
  },
  FOOD: {
    value: 'FOOD',
    label: 'Food',
    blurb: 'Festivals, crawls and tasting events',
    image: '/images/food.jpg',
    icon: UtensilsCrossed,
  },
  COMEDY: {
    value: 'COMEDY',
    label: 'Comedy',
    blurb: 'Stand-up, improv and open mics',
    image: '/images/arts.jpg',
    icon: Clapperboard,
  },
  EDUCATION: {
    value: 'EDUCATION',
    label: 'Education',
    blurb: 'Bootcamps, talks and reading circles',
    image: '/images/tech.jpg',
    icon: GraduationCap,
  },
  COMMUNITY: {
    value: 'COMMUNITY',
    label: 'Community',
    blurb: 'Local festivals and neighbourhood meetups',
    image: '/images/community.jpg',
    icon: HeartHandshake,
  },
  OTHER: {
    value: 'OTHER',
    label: 'More',
    blurb: 'Everything else worth showing up for',
    image: '/images/community.jpg',
    icon: Drama,
  },
};

export const CATEGORY_LIST: CategoryMeta[] = Object.values(CATEGORY_META);

export function getCategoryMeta(category: EventCategory): CategoryMeta {
  return CATEGORY_META[category] ?? CATEGORY_META.OTHER;
}

/** Common city suggestions for search inputs. Users can type any city. */
export const CITY_SUGGESTIONS = [
  'Mumbai',
  'Bengaluru',
  'Delhi',
  'Pune',
  'Hyderabad',
  'Goa',
  'Jaipur',
  'Kolkata',
  'Chennai',
  'Ahmedabad',
] as const;
