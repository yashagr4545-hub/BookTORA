import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { CATEGORY_LIST, CITY_SUGGESTIONS } from '@/data/categories';

const heroSearchSchema = z.object({
  q: z.string().trim().max(100, 'Search text must be at most 100 characters'),
  category: z.string(),
  city: z.string().trim().max(60, 'City must be at most 60 characters'),
});

type HeroSearchValues = z.infer<typeof heroSearchSchema>;

/**
 * Landing-page search interface. It builds a shareable /events URL; the
 * discovery page does the actual filtering and API call.
 */
export function SearchBar() {
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<HeroSearchValues>({
    resolver: zodResolver(heroSearchSchema),
    defaultValues: { q: '', category: '', city: '' },
  });

  const onSubmit = (values: HeroSearchValues) => {
    const params = new URLSearchParams();
    const q = values.q.trim();
    if (q) params.set('q', q);
    if (values.category) params.set('category', values.category);
    const city = values.city.trim();
    if (city) params.set('city', city);
    const search = params.toString();
    navigate(search ? `/events?${search}` : '/events');
  };

  return (
    <form
      role="search"
      aria-label="Event search"
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="rounded-2xl border border-white/10 bg-white p-4 shadow-lift sm:p-5"
    >
      <div className="grid gap-4 md:grid-cols-[1.4fr_1fr_1fr_auto] md:items-end">
        <div>
          <label htmlFor="hero-search-q" className="label-field">
            Search
          </label>
          <input
            id="hero-search-q"
            type="search"
            placeholder="Events, artists or venues"
            maxLength={100}
            className="input-field"
            aria-invalid={errors.q ? 'true' : undefined}
            aria-describedby={errors.q ? 'hero-search-q-error' : undefined}
            {...register('q')}
          />
          {errors.q?.message && (
            <p id="hero-search-q-error" role="alert" className="mt-1 text-xs font-medium text-rose-600">
              {errors.q.message}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="hero-search-category" className="label-field">
            Category
          </label>
          <select id="hero-search-category" className="input-field" {...register('category')}>
            <option value="">All categories</option>
            {CATEGORY_LIST.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="hero-search-city" className="label-field">
            City
          </label>
          <input
            id="hero-search-city"
            type="text"
            list="hero-search-cities"
            placeholder="Any city"
            maxLength={60}
            className="input-field"
            aria-invalid={errors.city ? 'true' : undefined}
            {...register('city')}
          />
          <datalist id="hero-search-cities">
            {CITY_SUGGESTIONS.map((city) => (
              <option key={city} value={city} />
            ))}
          </datalist>
        </div>

        <Button type="submit" size="lg" className="h-[46px] w-full md:w-auto">
          <Search className="h-4 w-4" aria-hidden="true" />
          Find events
        </Button>
      </div>
    </form>
  );
}

export default SearchBar;
