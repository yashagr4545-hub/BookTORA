import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/utils';
import { ApiError } from '@/services/api';
import { getHealth } from '@/services/health.service';
import {
  ApiConnectionStatus,
  classifyHealthError,
} from '@/components/layout/ApiConnectionStatus';

const mockedGetHealth = vi.mocked(getHealth);

describe('ApiConnectionStatus', () => {
  it('shows the connected state when /api/health is healthy', async () => {
    mockedGetHealth.mockResolvedValueOnce({ status: 'ok', db: 'connected' });
    renderWithProviders(<ApiConnectionStatus />);

    const banner = await screen.findByTestId('api-connection-status');
    expect(banner).toHaveAttribute('data-state', 'connected');
    expect(banner).toHaveTextContent(/api and database are available/i);
  });

  it('shows database unavailable when /api/health returns 503', async () => {
    mockedGetHealth.mockRejectedValueOnce(new ApiError('Database is not connected', 503));
    renderWithProviders(<ApiConnectionStatus />);

    const banner = await screen.findByTestId('api-connection-status');
    expect(banner).toHaveAttribute('data-state', 'database_unavailable');
    expect(banner).toHaveTextContent(/mongodb is not connected/i);
  });

  it('shows backend unavailable on a network error and retries on request', async () => {
    const user = userEvent.setup();
    mockedGetHealth
      .mockRejectedValueOnce(new ApiError('Network error. Check your connection.', null))
      .mockResolvedValueOnce({ status: 'ok', db: 'connected' });
    renderWithProviders(<ApiConnectionStatus />);

    const banner = await screen.findByTestId('api-connection-status');
    expect(banner).toHaveAttribute('data-state', 'backend_unavailable');
    expect(banner).toHaveTextContent(/backend unavailable/i);

    await user.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText(/api and database are available/i)).toBeInTheDocument();
  });

  it('shows request failed for other server or client errors', async () => {
    mockedGetHealth.mockRejectedValueOnce(new ApiError('Request failed with status 500', 500));
    renderWithProviders(<ApiConnectionStatus />);

    const banner = await screen.findByTestId('api-connection-status');
    expect(banner).toHaveAttribute('data-state', 'request_failed');
    expect(banner).toHaveTextContent(/request failed/i);
  });

  it('classifies errors into connection states', () => {
    expect(classifyHealthError(new ApiError('db', 503))).toBe('database_unavailable');
    expect(classifyHealthError(new ApiError('offline', null))).toBe('backend_unavailable');
    expect(classifyHealthError(new ApiError('bad', 500))).toBe('request_failed');
    expect(classifyHealthError(new Error('other'))).toBe('request_failed');
  });
});
