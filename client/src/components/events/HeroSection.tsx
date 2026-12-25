import { useState } from 'react';
import { ArrowRight, BadgeCheck, CalendarCheck, Sparkles } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import { SearchBar } from './SearchBar';

const HERO_POINTS = [
  { icon: Sparkles, label: 'Curated events across India' },
  { icon: BadgeCheck, label: 'Organizers you can trust' },
  { icon: CalendarCheck, label: 'Plan a night out in minutes' },
];

export function HeroSection() {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <section
      aria-labelledby="hero-heading"
      className="relative overflow-hidden bg-navy-950 bg-gradient-to-br from-navy-950 via-navy-900 to-violet-950 text-white"
    >
      {!imageFailed && (
        <img
          src="/images/hero.jpg"
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          onError={() => setImageFailed(true)}
          className="absolute inset-0 h-full w-full object-cover opacity-40"
        />
      )}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-navy-950 via-navy-950/85 to-navy-950/45"
      />
      <div
        aria-hidden="true"
        className="absolute -top-20 -right-20 h-72 w-72 rounded-full bg-violet-600/25 blur-3xl"
      />

      <div className="container-page relative py-14 sm:py-20 lg:py-24">
        <div className="max-w-3xl animate-fade-up">
          <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-bold tracking-[0.16em] text-violet-200 uppercase backdrop-blur">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            BOOKTORA · Discover. Book. Experience.
          </p>
          <h1
            id="hero-heading"
            className="mt-5 text-4xl leading-[1.08] font-extrabold tracking-tight sm:text-5xl lg:text-6xl"
          >
            Your next great{' '}
            <span className="text-violet-300">experience</span> is closer than
            you think.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-navy-100 sm:text-lg">
            Live music, comedy nights, tech summits, food festivals and
            community gatherings — find events worth leaving the house for, all
            in one place.
          </p>

          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2.5 text-sm text-navy-100">
            {HERO_POINTS.map((point) => {
              const Icon = point.icon;
              return (
                <li key={point.label} className="inline-flex items-center gap-2">
                  <Icon className="h-4 w-4 text-violet-300" aria-hidden="true" />
                  {point.label}
                </li>
              );
            })}
          </ul>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <ButtonLink to="/events" size="lg">
              Explore Events
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </ButtonLink>
          </div>
        </div>

        <div className="relative mt-9 max-w-5xl animate-fade-up">
          <SearchBar />
        </div>
      </div>
    </section>
  );
}

export default HeroSection;
