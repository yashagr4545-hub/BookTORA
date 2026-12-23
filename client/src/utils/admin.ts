export type AdminBadgeTone = 'violet' | 'navy' | 'neutral' | 'success' | 'warning' | 'danger';

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function organizerStatusMeta(status: string): { label: string; tone: AdminBadgeTone } {
  switch (status) {
    case 'APPROVED':
      return { label: 'Approved', tone: 'success' };
    case 'PENDING':
      return { label: 'Pending', tone: 'warning' };
    case 'REJECTED':
      return { label: 'Rejected', tone: 'danger' };
    case 'SUSPENDED':
      return { label: 'Suspended', tone: 'neutral' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function eventStatusMeta(status: string): { label: string; tone: AdminBadgeTone } {
  switch (status) {
    case 'PUBLISHED':
      return { label: 'Published', tone: 'success' };
    case 'PENDING_REVIEW':
      return { label: 'Pending review', tone: 'warning' };
    case 'DRAFT':
      return { label: 'Draft', tone: 'neutral' };
    case 'REJECTED':
      return { label: 'Rejected', tone: 'danger' };
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'danger' };
    case 'COMPLETED':
      return { label: 'Completed', tone: 'navy' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function paymentStatusMeta(status: string): { label: string; tone: AdminBadgeTone } {
  switch (status) {
    case 'SUCCEEDED':
      return { label: 'Succeeded', tone: 'success' };
    case 'PARTIALLY_REFUNDED':
      return { label: 'Partially refunded', tone: 'warning' };
    case 'REFUNDED':
      return { label: 'Refunded', tone: 'navy' };
    case 'PROCESSING':
      return { label: 'Processing', tone: 'violet' };
    case 'REQUIRES_PAYMENT':
      return { label: 'Requires payment', tone: 'neutral' };
    case 'FAILED':
      return { label: 'Failed', tone: 'danger' };
    case 'CANCELED':
      return { label: 'Canceled', tone: 'neutral' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function roleLabel(role: string): string {
  switch (role) {
    case 'ADMIN':
      return 'Admin';
    case 'ORGANIZER':
      return 'Organizer';
    case 'USER':
      return 'User';
    default:
      return role;
  }
}

export function roleTone(role: string): AdminBadgeTone {
  if (role === 'ADMIN') return 'violet';
  if (role === 'ORGANIZER') return 'navy';
  return 'neutral';
}

const ACTION_LABELS: Record<string, string> = {
  ORGANIZER_APPROVED: 'Organizer approved',
  ORGANIZER_REJECTED: 'Organizer rejected',
  ORGANIZER_SUSPENDED: 'Organizer suspended',
  ORGANIZER_RESTORED: 'Organizer restored',
  EVENT_APPROVED: 'Event approved',
  EVENT_REJECTED: 'Event rejected',
  EVENT_UNPUBLISHED: 'Event unpublished',
  EVENT_FEATURED: 'Event featured',
  EVENT_UNFEATURED: 'Event unfeatured',
  EVENT_DELETED: 'Event deleted',
  USER_ROLE_CHANGED: 'User role changed',
  USER_SUSPENDED: 'User suspended',
  USER_REACTIVATED: 'User reactivated',
  REFUND_PROCESSED: 'Refund processed',
};

export function activityActionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

export const ACTIVITY_ACTION_OPTIONS = Object.keys(ACTION_LABELS);

export const ACTIVITY_TARGET_OPTIONS = ['USER', 'ORGANIZER', 'EVENT', 'BOOKING', 'PAYMENT'];

export const EVENT_CATEGORY_OPTIONS = [
  'MUSIC',
  'TECH',
  'BUSINESS',
  'SPORTS',
  'ARTS',
  'FOOD',
  'COMEDY',
  'EDUCATION',
  'COMMUNITY',
  'OTHER',
];

export function categoryLabel(category: string): string {
  return category.charAt(0) + category.slice(1).toLowerCase();
}

export function metadataSummary(metadata: Record<string, unknown>): string {
  const entries = Object.entries(metadata || {}).filter(
    ([, value]) => value !== null && value !== undefined && value !== ''
  );
  if (entries.length === 0) return '—';
  return entries
    .map(([key, value]) => `${key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
    .join(' · ');
}
