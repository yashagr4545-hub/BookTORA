import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { clearAuthSession } from '@/lib/authToken';

// Every mounted layout checks GET /api/health. Unit tests that are not about
// the connection banner get a healthy response by default.
vi.mock('@/services/health.service', () => ({
  getHealth: vi.fn().mockResolvedValue({ status: 'ok', db: 'connected' }),
}));

afterEach(() => {
  cleanup();
  clearAuthSession();
});
