import { describe, it, expect } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { Navbar } from './Navbar';
import { renderWithProviders } from '@/test/utils';

function TestPages() {
  return (
    <Routes>
      <Route path="/" element={<div>Home route</div>} />
      <Route path="/events" element={<div>Events route</div>} />
      <Route path="/login" element={<div>Login route</div>} />
      <Route path="/register" element={<div>Register route</div>} />
    </Routes>
  );
}

function renderNavbar(route = '/') {
  return renderWithProviders(
    <>
      <Navbar />
      <TestPages />
    </>,
    { route }
  );
}

describe('Navbar', () => {
  it('renders brand, primary links and auth links with correct targets', () => {
    renderNavbar('/');

    expect(screen.getByRole('link', { name: 'BOOKTORA home' })).toHaveAttribute('href', '/');

    const primary = screen.getByRole('navigation', { name: 'Primary' });
    expect(within(primary).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    expect(within(primary).getByRole('link', { name: 'Events' })).toHaveAttribute('href', '/events');
    expect(within(primary).getByRole('link', { name: 'Featured' })).toHaveAttribute('href', '/#featured');
    expect(within(primary).getByRole('link', { name: 'Categories' })).toHaveAttribute('href', '/#categories');

    for (const link of screen.getAllByRole('link', { name: 'Log in' })) {
      expect(link).toHaveAttribute('href', '/login');
    }
    for (const link of screen.getAllByRole('link', { name: 'Sign up' })) {
      expect(link).toHaveAttribute('href', '/register');
    }
  });

  it('navigates between pages through primary links', async () => {
    const user = userEvent.setup();
    renderNavbar('/');

    const primary = screen.getByRole('navigation', { name: 'Primary' });
    await user.click(within(primary).getByRole('link', { name: 'Events' }));

    expect(await screen.findByText('Events route')).toBeInTheDocument();
    expect(within(primary).getByRole('link', { name: 'Events' })).toHaveAttribute(
      'aria-current',
      'page'
    );

    await user.click(within(primary).getByRole('link', { name: 'Home' }));
    expect(await screen.findByText('Home route')).toBeInTheDocument();
  });

  it('opens and closes the mobile menu with the toggle button and Escape', async () => {
    const user = userEvent.setup();
    renderNavbar('/');

    const toggle = screen.getByRole('button', { name: 'Open menu' });
    const panel = document.getElementById('mobile-navigation');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('aria-controls', 'mobile-navigation');
    expect(panel).toHaveClass('hidden');

    await user.click(toggle);

    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect(panel).not.toHaveClass('hidden');

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
    expect(panel).toHaveClass('hidden');
  });

  it('navigates from the mobile menu and closes it', async () => {
    const user = userEvent.setup();
    renderNavbar('/');

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const mobileNav = screen.getByRole('navigation', { name: 'Mobile' });
    await user.click(within(mobileNav).getByRole('link', { name: 'Events' }));

    expect(await screen.findByText('Events route')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Open menu' })).toHaveAttribute(
        'aria-expanded',
        'false'
      );
      expect(document.getElementById('mobile-navigation')).toHaveClass('hidden');
    });
  });
});
