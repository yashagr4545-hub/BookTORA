import type { BookingSummary } from './booking';

export interface ProfileCompletion {
  completed: number;
  total: number;
  percent: number;
  missing: { key: string; label: string }[];
}

export interface DashboardStats {
  totalBookings: number;
  upcomingEvents: number;
  completedEvents: number;
  cancelledBookings: number;
  pendingBookings: number;
}

export interface DashboardStatsResult {
  stats: DashboardStats;
  profileCompletion: ProfileCompletion;
  recentBookings: BookingSummary[];
}

export type BookingListFilter = 'all' | 'upcoming' | 'completed' | 'cancelled' | 'pending';

export interface NotificationItem {
  _id: string;
  type: string;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}
