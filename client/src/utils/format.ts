const DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
};

const SHORT_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
};

const TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  hour: 'numeric',
  minute: '2-digit',
};

function safeTimeZone(timeZone?: string): string | undefined {
  if (!timeZone) return undefined;
  try {
    new Intl.DateTimeFormat('en-IN', { timeZone }).format(new Date());
    return timeZone;
  } catch {
    return undefined;
  }
}

/** Format an integer minor-unit amount, for example 149900 INR -> ₹1,499. */
export function formatCurrency(
  amountMinor: number,
  currency = 'INR',
  options: { maximumFractionDigits?: number } = {}
): string {
  const amount = amountMinor / 100;
  const hasFraction = !Number.isInteger(amount);
  const maximumFractionDigits =
    options.maximumFractionDigits ?? (hasFraction ? 2 : 0);
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits,
      minimumFractionDigits: hasFraction ? 2 : 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(hasFraction ? 2 : 0)}`;
  }
}

/** Format a date such as "Sat, 16 Jan 2027". */
export function formatEventDate(dateISO: string, timeZone?: string): string {
  const date = new Date(dateISO);
  if (Number.isNaN(date.getTime())) return 'Date to be announced';
  return new Intl.DateTimeFormat('en-IN', {
    ...DATE_OPTIONS,
    timeZone: safeTimeZone(timeZone),
  }).format(date);
}

/** Compact date for cards, for example "16 Jan". */
export function formatEventDateShort(dateISO: string, timeZone?: string): string {
  const date = new Date(dateISO);
  if (Number.isNaN(date.getTime())) return 'TBA';
  return new Intl.DateTimeFormat('en-IN', {
    ...SHORT_DATE_OPTIONS,
    timeZone: safeTimeZone(timeZone),
  }).format(date);
}

/** Format the start time and, when there is an end time, a range. */
export function formatEventTimeRange(
  startISO: string,
  endISO?: string,
  timeZone?: string
): string {
  const start = new Date(startISO);
  if (Number.isNaN(start.getTime())) return '';
  const zone = safeTimeZone(timeZone);
  const startText = new Intl.DateTimeFormat('en-IN', {
    ...TIME_OPTIONS,
    timeZone: zone,
  }).format(start);
  if (!endISO) return startText;
  const end = new Date(endISO);
  if (Number.isNaN(end.getTime())) return startText;
  const endText = new Intl.DateTimeFormat('en-IN', {
    ...TIME_OPTIONS,
    timeZone: zone,
  }).format(end);
  return `${startText} – ${endText}`;
}

/** Two-letter initials for avatar placeholders. */
export function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'B';
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}
