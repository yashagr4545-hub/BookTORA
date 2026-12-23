import { useQuery } from '@tanstack/react-query';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { EventGrid } from './EventGrid';
import * as eventService from '@/services/event.service';
import type { EventCategory } from '@/types/event';

interface RelatedEventsProps {
  currentSlug: string;
  category: EventCategory;
}

export function RelatedEvents({ currentSlug, category }: RelatedEventsProps) {
  const query = useQuery({
    queryKey: ['events', 'related', currentSlug, category],
    queryFn: () => eventService.getRelatedEvents(currentSlug, category, 3),
  });

  if (query.isError) return null;

  if (query.isPending) {
    return (
      <section aria-label="Related events">
        <SectionHeading eyebrow="Keep exploring" title="You might also like" />
        <LoadingSkeleton count={3} label="Loading related events" />
      </section>
    );
  }

  const events = query.data.events;
  if (events.length === 0) return null;

  return (
    <section aria-label="Related events">
      <SectionHeading
        eyebrow="Keep exploring"
        title="You might also like"
        description="More events in the same category, picked for you."
      />
      <EventGrid events={events} />
    </section>
  );
}

export default RelatedEvents;
