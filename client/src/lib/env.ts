/**
 * Client environment helpers.
 * Only VITE_ variables reach the browser; never put Stripe secret keys here.
 */

/**
 * API base URL. In production builds VITE_API_URL is required: there is no
 * localhost fallback, so a misconfigured deployment fails loudly instead of
 * sending browser requests to localhost. The DEV branch is removed from the
 * production bundle by Vite.
 */
export function getApiUrl(): string {
  const raw = String(import.meta.env.VITE_API_URL || '').trim();
  if (raw) return raw.replace(/\/+$/, '');
  if (import.meta.env.DEV) return 'http://localhost:5000/api';
  throw new Error('VITE_API_URL is not set. Set it to the public API URL ending with /api.');
}

/** Stripe publishable key (pk_test_... or pk_live_...). Safe for the browser. */
export function getStripePublishableKey(): string {
  return String(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '').trim();
}

export const env = {
  apiUrl: getApiUrl(),
  isProduction: import.meta.env.PROD,
  stripePublishableKey: getStripePublishableKey(),
};
