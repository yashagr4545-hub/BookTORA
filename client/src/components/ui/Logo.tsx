import { cn } from '@/utils/cn';

interface LogoProps {
  variant?: 'dark' | 'light';
  className?: string;
  showWordmark?: boolean;
}

export function Logo({ variant = 'dark', className, showWordmark = true }: LogoProps) {
  const wordColor = variant === 'light' ? 'text-white' : 'text-navy-950';
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <svg
        viewBox="0 0 64 64"
        className="h-9 w-9 shrink-0"
        role="img"
        aria-label="BOOKTORA logo"
      >
        <rect width="64" height="64" rx="16" fill="#0B1B3A" />
        <path
          d="M19 18h14a8 8 0 0 1 8 8v22a8 8 0 0 0-8-8H19z"
          fill="#7C3AED"
        />
        <path
          d="M45 18H31a8 8 0 0 0-8 8v22a8 8 0 0 1 8-8h14z"
          fill="#FFFFFF"
          fillOpacity="0.94"
        />
        <circle cx="38" cy="27" r="3.2" fill="#7C3AED" />
      </svg>
      {showWordmark && (
        <span className={cn('text-lg font-extrabold tracking-tight', wordColor)}>
          BOOK<span className="text-violet-500">TORA</span>
        </span>
      )}
    </span>
  );
}

export default Logo;
