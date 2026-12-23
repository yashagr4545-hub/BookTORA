import { useEffect, useState } from 'react';

/** "MM:SS" for a remaining number of seconds. */
export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function secondsUntil(target: string | null | undefined): number | null {
  if (!target) return null;
  const timestamp = new Date(target).getTime();
  if (Number.isNaN(timestamp)) return null;
  return Math.max(0, Math.ceil((timestamp - Date.now()) / 1000));
}

/**
 * Counts down to an ISO timestamp. Returns null when disabled or no target.
 * The server is the source of truth for expiry; this is display + a trigger
 * to re-check the booking status when the countdown reaches zero.
 */
export function useCountdown(target: string | null | undefined, active = true): number | null {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(() =>
    active ? secondsUntil(target) : null
  );

  useEffect(() => {
    if (!active || !target) {
      setSecondsLeft(null);
      return undefined;
    }

    const tick = () => setSecondsLeft(secondsUntil(target));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [target, active]);

  return secondsLeft;
}

export default useCountdown;
