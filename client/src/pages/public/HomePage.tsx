import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { SearchX } from 'lucide-react';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { EventGrid } from '@/components/events/EventGrid';
import { HeroSection } from '@/components/events/HeroSection';
import { CategoryCard } from '@/components/events/CategoryCard';
import { getCategoryMeta } from '@/data/categories';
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

  const categoriesQuery = useQuery({
    queryKey: ['homepage', 'categories'],
    queryFn: () => eventService.getEventCategories(),
    staleTime: 5 * 60_000,
  });

  const featured = featuredQuery.data?.events ?? [];
  const upcoming = eventsQuery.data?.events ?? [];
  const categories = (categoriesQuery.data?.categories ?? []).map((item) => ({
    meta: getCategoryMeta(item.category),
    count: item.count,
  }));

  const isLoading = featuredQuery.isPending || eventsQuery.isPending || categoriesQuery.isPending;
  const isError = featuredQuery.isError || eventsQuery.isError || categoriesQuery.isError;

  const retryAll = () => {
    if (featuredQuery.isError) void featuredQuery.refetch();
    if (eventsQuery.isError) void eventsQuery.refetch();
    if (categoriesQuery.isError) void categoriesQuery.refetch();
  };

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
    const firstError = featuredQuery.error ?? eventsQuery.error ?? categoriesQuery.error;
    return (
      <div className="container-page py-8">
        <ErrorState
          title="Could not load homepage data"
          message={firstError instanceof Error ? firstError.message : 'Please try again.'}
          onRetry={retryAll}
        />
      </div>
    );
  }

  return (
    <div>
      <HeroSection />

      <div className="container-page py-8">
        {/* Featured Events */}
        <section className="mb-12" aria-labelledby="featured-events-heading">
          <div className="mb-6 flex items-center justify-between">
            <h2 id="featured-events-heading" className="text-2xl font-bold text-navy-950">
              Featured Events
            </h2>
            <Link
              to="/events?sort=-rating"
              className="text-sm font-semibold text-violet-600 hover:text-violet-800"
            >
              View All Featured
            </Link>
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
        <section className="mb-12" aria-labelledby="upcoming-events-heading">
          <div className="mb-6 flex items-center justify-between">
            <h2 id="upcoming-events-heading" className="text-2xl font-bold text-navy-950">
              Upcoming Events
            </h2>
            <Link
              to="/events"
              className="text-sm font-semibold text-violet-600 hover:text-violet-800"
            >
              View All Events
            </Link>
          </div>
          {upcoming.length > 0 ? (
            <EventGrid events={upcoming} />
          ) : (
            <EmptyState
              icon={SearchX}
              title="No upcoming events"
              description="New events will appear here when organizers publish them"
            />
          )}
        </section>

        {/* Browse by Category */}
        <section aria-labelledby="browse-categories-heading">
          <div className="mb-6 flex items-center justify-between">
            <h2 id="browse-categories-heading" className="text-2xl font-bold text-navy-950">
              Browse by Category
            </h2>
            {categoriesQuery.data && categoriesQuery.data.total > 0 && (
              <span className="text-sm text-slate-600">
                {categoriesQuery.data.total}{' '}
                {categoriesQuery.data.total === 1 ? 'event' : 'events'} across{' '}
                {categories.length} {categories.length === 1 ? 'category' : 'categories'}
              </span>
            )}
          </div>
          {categories.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
              {categories.map(({ meta, count }) => (
                <CategoryCard key={meta.value} category={meta} count={count} />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={SearchX}
              title="No categories yet"
              description="Categories appear here when published upcoming events are available"
            />
          )}
        </section>
      </div>
    </div>
  );
}
