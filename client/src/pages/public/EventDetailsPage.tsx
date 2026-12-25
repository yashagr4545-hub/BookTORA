import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MapPin, CalendarDays, Clock, ArrowRight, Building2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { EventImage } from '@/components/ui/EventImage';
import { PriceDisplay } from '@/components/ui/PriceDisplay';
import { Badge } from '@/components/ui/Badge';
import * as eventService from '@/services/event.service';
import { formatEventDate, formatEventTimeRange } from '@/utils/format';
import { getCategoryMeta } from '@/data/categories';

export function EventDetailsPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const query = useQuery({
    queryKey: ['event', slug],
    queryFn: () => eventService.getEventBySlug(slug!),
    enabled: !!slug,
  });

  if (query.isPending) {
    return (
      <div className="container-page py-8" role="status" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading event details</span>
        <Skeleton className="mb-6 h-64 w-full rounded-2xl" />
        <Skeleton className="mb-4 h-8 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="container-page py-8">
        <ErrorState
          title="Event could not be loaded"
          message={query.error instanceof Error ? query.error.message : 'Please try again.'}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  const event = query.data.event;
  const category = getCategoryMeta(event.category);
  const venueAddress = [
    event.venue.addressLine,
    event.venue.city,
    event.venue.state,
    event.venue.country,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="container-page py-8">
      <div className="relative mb-6 aspect-[16/9] w-full overflow-hidden rounded-2xl bg-slate-200">
        <EventImage
          src={event.coverImageUrl}
          alt={`${event.title} cover`}
          className="h-full w-full object-cover"
        />
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Badge tone="violet">{category.label}</Badge>
        {event.isSoldOut && <Badge tone="danger">Sold out</Badge>}
      </div>

      <h1 className="text-3xl font-bold text-navy-950">{event.title}</h1>

      <div className="mt-4 space-y-3 text-slate-600">
        <p className="flex items-center gap-2">
          <CalendarDays className="h-5 w-5 text-violet-600" aria-hidden="true" />
          <span>{formatEventDate(event.startDate, event.timezone)}</span>
        </p>
        {formatEventTimeRange(event.startDate, event.endDate, event.timezone) && (
          <p className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-violet-600" aria-hidden="true" />
            <span>{formatEventTimeRange(event.startDate, event.endDate, event.timezone)}</span>
          </p>
        )}
        <p className="flex items-start gap-2">
          <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-violet-600" aria-hidden="true" />
          <span>
            <span className="font-semibold text-navy-950">{event.venue.name}</span>
            {venueAddress ? `, ${venueAddress}` : ''}
          </span>
        </p>
        <p className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-violet-600" aria-hidden="true" />
          <span>
            Organized by{' '}
            <span className="font-semibold text-navy-950">
              {event.organizer.organizationName}
            </span>
          </span>
        </p>
      </div>

      {event.description && (
        <div className="mt-6">
          <h2 className="text-xl font-bold text-navy-950 mb-2">About this event</h2>
          <p className="text-slate-600">{event.description}</p>
        </div>
      )}

      <div className="mt-8">
        <h2 className="text-xl font-bold text-navy-950 mb-4">Tickets</h2>
        {event.ticketTypes.length === 0 ? (
          <p className="text-sm text-slate-600">No ticket tiers are available right now.</p>
        ) : (
          <div className="space-y-3">
            {event.ticketTypes.map((ticket) => (
              <div
                key={ticket._id}
                className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4"
              >
                <div>
                  <p className="font-bold text-navy-950">{ticket.name}</p>
                  {ticket.description && (
                    <p className="text-sm text-slate-600">{ticket.description}</p>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <PriceDisplay amount={ticket.price} currency={ticket.currency} size="md" />
                  <p className="text-xs text-slate-500">
                    {ticket.available} available
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-8">
        <Button
          onClick={() => navigate(`/checkout/${encodeURIComponent(event.slug)}`)}
          disabled={event.isSoldOut || event.ticketTypes.length === 0}
        >
          {event.isSoldOut ? 'Sold out' : 'Get tickets'}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
