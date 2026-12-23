import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, MapPin, Star } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { EventImage } from '@/components/ui/EventImage';
import { PriceDisplay } from '@/components/ui/PriceDisplay';
import { getCategoryMeta } from '@/data/categories';
import type { EventSummary } from '@/types/event';
import { formatEventDate, formatEventTimeRange } from '@/utils/format';

interface EventCardProps {
  event: EventSummary;
}

export function EventCard({ event }: EventCardProps) {
  const category = getCategoryMeta(event.category);
  const timeRange = formatEventTimeRange(event.startDate, event.endDate, event.timezone);

  return (
    <article className="group h-full">
      <Link
        to={`/events/${encodeURIComponent(event.slug)}`}
        className="flex h-full flex-col overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-lift focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        <div className="relative aspect-[16/10] overflow-hidden bg-slate-200">
          <EventImage
            src={event.coverImageUrl}
            alt={`${event.title} cover`}
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-navy-950/50 via-navy-950/5 to-transparent"
            aria-hidden="true"
          />
          <div className="absolute top-3 left-3 flex flex-wrap gap-2">
            <Badge tone="violet">{category.label}</Badge>
            {event.isSoldOut && <Badge tone="danger">Sold out</Badge>}
            {event.minPrice === 0 && !event.isSoldOut && <Badge tone="success">Free entry</Badge>}
          </div>
        </div>

        <div className="flex flex-1 flex-col p-5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-slate-500">
            <CalendarDays className="h-3.5 w-3.5 text-violet-600" aria-hidden="true" />
            <span>{formatEventDate(event.startDate, event.timezone)}</span>
            {timeRange && <span className="text-slate-400">· {timeRange}</span>}
          </p>

          <h3 className="mt-2 line-clamp-2 text-lg leading-snug font-bold text-navy-950 transition-colors group-hover:text-violet-700">
            {event.title}
          </h3>

          <p className="mt-2 flex items-start gap-1.5 text-sm text-slate-600">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="line-clamp-1">
              {event.venue.name}, {event.venue.city}
            </span>
          </p>

          <p className="mt-1.5 text-xs text-slate-500">
            By <span className="font-medium text-slate-600">{event.organizer.organizationName}</span>
          </p>

          {event.ratingCount > 0 && (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
              <span className="font-bold text-navy-900">{event.ratingAverage.toFixed(1)}</span>
              <span>({event.ratingCount} reviews)</span>
            </p>
          )}

          <div className="mt-auto flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <PriceDisplay amount={event.minPrice} currency={event.currency} from size="md" />
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-violet-700 transition-all group-hover:gap-2">
              {event.isSoldOut ? 'View details' : 'Get tickets'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
        </div>
      </Link>
    </article>
  );
}

export default EventCard;
