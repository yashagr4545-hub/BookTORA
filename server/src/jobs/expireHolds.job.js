import { expireHolds } from '../services/booking.service.js';
import { logger } from '../utils/logger.js';

/**
 * Periodic sweep that turns lapsed PENDING_PAYMENT holds into EXPIRED and
 * releases their stock and coupon usage exactly once. The sweep is safe to run
 * concurrently with itself and with cancellation/webhook requests.
 */

const DEFAULT_INTERVAL_MS = 30_000;

let timer = null;

export function startExpiryJob(intervalMs = DEFAULT_INTERVAL_MS) {
  if (timer) return timer;

  timer = setInterval(() => {
    expireHolds()
      .then((result) => {
        if (result.expired > 0) {
          logger.info(`Expired ${result.expired} unpaid booking hold(s)`);
        }
      })
      .catch((error) => {
        logger.error('Booking hold expiry sweep failed', error instanceof Error ? error : undefined);
      });
  }, intervalMs);

  timer.unref?.();
  return timer;
}

export function stopExpiryJob() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

export default startExpiryJob;
