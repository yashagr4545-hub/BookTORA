import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import { ImageOff } from 'lucide-react';
import { cn } from '@/utils/cn';

interface EventImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'alt'> {
  src?: string;
  alt: string;
  /** Classes for the CSS fallback block; defaults to the image classes. */
  fallbackClassName?: string;
  /** Show a short label and icon inside the fallback. */
  showFallbackLabel?: boolean;
}

/**
 * Image with a CSS-based placeholder. If the image is missing or fails to
 * load, a navy/violet placeholder is shown instead of a broken image icon.
 */
export function EventImage({
  src,
  alt,
  className,
  fallbackClassName,
  showFallbackLabel = true,
  onError,
  ...rest
}: EventImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={cn(
          'flex h-full w-full items-center justify-center bg-gradient-to-br from-navy-900 via-navy-800 to-violet-900 text-white/75',
          fallbackClassName ?? className
        )}
      >
        <div className="flex flex-col items-center gap-1.5 px-3 text-center">
          <ImageOff className="h-6 w-6" aria-hidden="true" />
          {showFallbackLabel && (
            <span className="text-[11px] font-semibold tracking-wide uppercase">
              Event image unavailable
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      onError={(event) => {
        setFailed(true);
        onError?.(event);
      }}
      {...rest}
    />
  );
}

export default EventImage;
