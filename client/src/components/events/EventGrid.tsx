import { EventCard } from './EventCard';
import type { EventSummary } from '@/types/event';
import { cn } from '@/utils/cn';

interface EventGridProps {
  events: EventSummary[];
  className?: string;
}

export function EventGrid({ events, className }: EventGridProps) {
  return (
    <div className={cn('grid gap-6 sm:grid-cols-2 xl:grid-cols-3', className)}>
      {events.map((event) => (
        <EventCard key={event._id} event={event} />
      ))}
    </div>
  );
}

export default EventGrid;
