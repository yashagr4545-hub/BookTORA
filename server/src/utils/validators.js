/**
 * Shared schema helpers for Mongoose models.
 */

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isHttpUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Optional URL validator: undefined passes, any other value must be a valid http(s) URL. */
export function httpUrlValidator(label = 'URL') {
  return {
    validator: (value) => value == null || isHttpUrl(value),
    message: `${label} must be a valid http(s) URL`,
  };
}

/** Integer validator for money, counters and quantities. */
export function integerValidator(label = 'value') {
  return {
    validator: (value) => value == null || Number.isInteger(value),
    message: `${label} must be an integer`,
  };
}
