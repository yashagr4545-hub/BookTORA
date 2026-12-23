import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { AuthProvider } from '@/context/AuthContext';
import { AppRoutes } from '@/routes/AppRoutes';

export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: 0 },
      mutations: { retry: false },
    },
  });
}

export function LocationDisplay() {
  const location = useLocation();
  return (
    <div data-testid="location">
      {location.pathname}
      {location.search}
      {location.hash}
    </div>
  );
}

/** Render the whole app (routes, layout, providers) at a memory route. */
export function renderApp(route = '/') {
  const client = createTestQueryClient();
  const utils = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <AuthProvider>
          <AppRoutes />
          <LocationDisplay />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { client, ...utils };
}

/** Render any element tree with a memory router and a fresh query client. */
export function renderWithProviders(ui: ReactElement, { route = '/' } = {}) {
  const client = createTestQueryClient();
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <AuthProvider>{ui}</AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

export function getLocation(): string {
  return document.querySelector('[data-testid="location"]')?.textContent ?? '';
}

export async function findResultsText(expected: string | RegExp): Promise<string> {
  const element = await import('@testing-library/react').then((rtl) =>
    rtl.waitFor(() => {
      const node = rtl.screen.getByTestId('results-summary');
      const text = node.textContent ?? '';
      const matches =
        typeof expected === 'string' ? text.includes(expected) : expected.test(text);
      if (!matches) throw new Error(`Results summary was: ${text}`);
      return node;
    })
  );
  return element.textContent ?? '';
}
