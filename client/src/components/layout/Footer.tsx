import { Link } from 'react-router-dom';
import { AtSign, Mail, MapPin } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { CATEGORY_LIST } from '@/data/categories';

const exploreLinks = [
  { label: 'Home', to: '/' },
  { label: 'All events', to: '/events' },
  { label: 'Featured', to: '/#featured' },
  { label: 'Upcoming', to: '/#upcoming' },
];

const accountLinks = [
  { label: 'Log in', to: '/login' },
  { label: 'Sign up', to: '/register' },
  { label: 'For organizers', to: '/register' },
];

const footerCategories = CATEGORY_LIST.filter((category) =>
  ['MUSIC', 'TECH', 'COMEDY', 'FOOD', 'SPORTS'].includes(category.value)
);

export function Footer() {
  return (
    <footer className="bg-navy-950 text-navy-200">
      <div className="container-page py-14 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Link to="/" aria-label="BOOKTORA home" className="inline-block">
              <Logo variant="light" />
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-navy-200/80">
              BOOKTORA brings music, tech, comedy, food, sports and community
              experiences together in one place. Discover what is on, book your
              spot and look forward to the moment.
            </p>
            <p className="mt-5 text-xs font-semibold tracking-[0.18em] text-violet-300 uppercase">
              Discover. Book. Experience.
            </p>
          </div>

          <div>
            <h2 className="text-sm font-bold tracking-wide text-white uppercase">Explore</h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {exploreLinks.map((link) => (
                <li key={link.label}>
                  <Link to={link.to} className="transition hover:text-white">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-bold tracking-wide text-white uppercase">Categories</h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {footerCategories.map((category) => (
                <li key={category.value}>
                  <Link
                    to={`/events?category=${category.value}`}
                    className="transition hover:text-white"
                  >
                    {category.label} events
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-bold tracking-wide text-white uppercase">Account</h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {accountLinks.map((link) => (
                <li key={link.label}>
                  <Link to={link.to} className="transition hover:text-white">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-6 space-y-2 text-xs text-navy-200/70">
              <p className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                hello@booktora.example
              </p>
              <p className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                India
              </p>
              <p className="flex items-center gap-2">
                <AtSign className="h-3.5 w-3.5" aria-hidden="true" />
                @booktora
              </p>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-white/10 pt-6 text-xs text-navy-200/70 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} BOOKTORA. All rights reserved.</p>
          <p>Prices shown in INR. Event details are subject to change by the organizer.</p>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
