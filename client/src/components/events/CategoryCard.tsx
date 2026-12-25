import { Link } from 'react-router-dom';
import { EventImage } from '@/components/ui/EventImage';
import type { CategoryMeta } from '@/data/categories';

interface CategoryCardProps {
  category: CategoryMeta;
  /** Number of published upcoming events in this category (from the API). */
  count?: number;
}

export function CategoryCard({ category, count }: CategoryCardProps) {
  const Icon = category.icon;
  return (
    <Link
      to={`/events?category=${category.value}`}
      className="group relative flex min-h-44 flex-col justify-end overflow-hidden rounded-2xl bg-navy-950 p-5 text-white shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-lift focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:outline-none"
    >
      <EventImage
        src={category.image}
        alt={`${category.label} events`}
        loading="lazy"
        showFallbackLabel={false}
        className="absolute inset-0 h-full w-full object-cover opacity-55 transition duration-500 group-hover:scale-105 group-hover:opacity-70"
        fallbackClassName="absolute inset-0 h-full w-full opacity-70"
      />
      <div
        className="absolute inset-0 bg-gradient-to-t from-navy-950 via-navy-950/55 to-navy-950/10"
        aria-hidden="true"
      />
      {typeof count === 'number' && (
        <span className="absolute top-4 right-4 rounded-full border border-white/20 bg-navy-950/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">
          {count} {count === 1 ? 'event' : 'events'}
        </span>
      )}
      <div className="relative">
        <span className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 text-white backdrop-blur">
          <Icon className="h-4.5 w-4.5" aria-hidden="true" />
        </span>
        <h3 className="text-base font-bold">{category.label}</h3>
        <p className="mt-0.5 line-clamp-2 text-xs text-white/75">{category.blurb}</p>
      </div>
    </Link>
  );
}

export default CategoryCard;
