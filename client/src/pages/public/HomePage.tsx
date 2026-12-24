import { useQuery } from '@tanstack/react-query';
import { SearchX } from 'lucide-react';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { EventGrid } from '@/components/events/EventGrid';
import { HeroSection } from '@/components/events/HeroSection';
import { CategoryCard } from '@/components/events/CategoryCard';
import { CATEGORY_LIST } from '@/data/categories';
import * as eventService from '@/services/event.service';

export function HomePage() {
  const featuredQuery = useQuery({
    queryKey: ['homepage', 'featured'],
    queryFn: () => eventService.getFeaturedEvents(4),
    staleTime: 5 * 60_000,
  });

  const eventsQuery = useQuery({
    queryKey: ['homepage', 'upcoming'],
    queryFn: () => eventService.getEvents({ limit: 6, sort: 'startDate', page: 1 }),
    staleTime: 5 * 60_000,
  });

  const featured = featuredQuery.data?.events ?? [];
  const upcoming = eventsQuery.data?.events ?? [];

  const isLoading = featuredQuery.isPending || eventsQuery.isPending;
  const isError = featuredQuery.isError || eventsQuery.isError;

  if (isLoading) {
    return (
      <div className="container-page py-8">
        <div className="space-y-6" role="status" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading homepage</span>
          <Skeleton className="h-64 w-full rounded-2xl" />
          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-80 w-full rounded-2xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="container-page py-8">
        <ErrorState
          title="Could not load homepage data"
          message={featuredQuery.error instanceof Error ? featuredQuery.error.message : 'Please try again.'}
          onRetry={() => void featuredQuery.refetch()}
        />
      </div>
    );
  }

  return (
    <div>
      <HeroSection />

      <div className="container-page py-8">
        {/* Featured Events */}
        <section className="mb-12">
          <div className="mb-6 flex items-center justify-between">
            <h2 className="text-2xl font-bold text-navy-950">Featured Events</h2>
            <a
              href="/events?sort=-rating"
              className="text-sm font-semibold text-violet-600 hover:text-violet-800"
            >
              View All Featured
            </a>
          </div>
          {featured.length > 0 ? (
            <EventGrid events={featured} />
          ) : (
            <EmptyState
              icon={SearchX}
              title="No featured events"
              description="Check back later for upcoming featured events"
            />
          )}
        </section>

        {/* Upcoming Events */}
        <section className="mb-12">
          <div className="mb-6 flex items-center justify-between">
            <h2 className="text-2xl font-bold text-navy-950">Upcoming Events</h2>
            <a
              href="/events"
              className="text-sm font-semibold text-violet-600 hover:text-violet-800"
            >
              View All Events
            </a>
          </div>
          {upcoming.length > 0 ? (
            <EventGrid events={upcoming} />
          ) : (
            <EmptyState
              icon={SearchX}
              title="No upcoming events"
              description="Try adjusting your filters"
            />
          )}
        </section>

        {/* Browse by Category */}
        <section>
          <h2 className="text-2xl font-bold text-navy-950 mb-6">Browse by Category</h2>
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {CATEGORY_LIST.map((category) => (
              <CategoryCard key={category.value} category={category} />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}