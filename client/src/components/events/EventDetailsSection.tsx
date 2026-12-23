import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';

interface EventDetailsSectionProps {
  id?: string;
  title: string;
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
}

export function EventDetailsSection({
  id,
  title,
  icon: Icon,
  children,
  className,
}: EventDetailsSectionProps) {
  return (
    <section
      id={id}
      className={cn(
        'rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-7',
        className
      )}
    >
      <h2 className="flex items-center gap-2.5 text-lg font-bold text-navy-950">
        {Icon && <Icon className="h-5 w-5 text-violet-600" aria-hidden="true" />}
        {title}
      </h2>
      <div className="mt-4 text-sm leading-relaxed text-slate-600">{children}</div>
    </section>
  );
}

export default EventDetailsSection;
