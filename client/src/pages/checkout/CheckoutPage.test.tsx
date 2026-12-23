import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { setAuthSession } from '@/lib/authToken';
import { ApiError } from '@/services/api';
import * as eventService from '@/services/event.service';
import * as bookingService from '@/services/booking.service';
import * as paymentService from '@/services/payment.service';
import type { EventDetails } from '@/types/event';
import type { Booking } from '@/types/booking';
import { renderApp, getLocation } from '@/test/utils';

vi.mock('@/services/event.service');
vi.mock('@/services/booking.service');
vi.mock('@/services/payment.service');
vi.mock('@/components/checkout/PaymentStep', () => ({
  PaymentStep: ({
    onSuccess,
    onError,
  }: {
    clientSecret: string;
    onSuccess: () => void;
    onError: (message: string) => void;
  }) => (
    <div data-testid="payment-step">
      <button type="button" onClick={onSuccess}>
        Mock pay success
      </button>
      <button type="button" onClick={() => onError('Your card was declined.')}>
        Mock pay failure
      </button>
    </div>
  ),
}));

const getEventBySlug = vi.mocked(eventService.getEventBySlug);
const createBooking = vi.mocked(bookingService.createBooking);
const getBookingDetail = vi.mocked(bookingService.getBookingDetail);
const createPaymentIntent = vi.mocked(paymentService.createPaymentIntent);
const waitForBookingConfirmation = vi.mocked(paymentService.waitForBookingConfirmation);
const validateCoupon = vi.mocked(paymentService.validateCoupon);

const future = (minutes = 10) => new Date(Date.now() + minutes * 60 * 1000).toISOString();

function makeEvent(overrides: Partial<EventDetails> = {}): EventDetails {
  const startDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  return {
    _id: '64b000000000000000000001',
    title: 'Test Music Night',
    slug: 'test-music-night',
    category: 'MUSIC',
    coverImageUrl: '',
    venue: { name: 'Test Arena', city: 'Mumbai', country: 'India' },
    startDate,
    endDate: new Date(new Date(startDate).getTime() + 3 * 60 * 60 * 1000).toISOString(),
    timezone: 'Asia/Kolkata',
    minPrice: 100000,
    maxPrice: 250000,
    currency: 'INR',
    isSoldOut: false,
    ratingAverage: 0,
    ratingCount: 0,
    description: 'A test event for checkout.',
    tags: [],
    galleryImageUrls: [],
    isOnline: false,
    organizer: { organizationName: 'Nova Live', slug: 'nova-live' },
    ticketTypes: [
      {
        _id: '64b000000000000000000011',
        name: 'General',
        price: 100000,
        currency: 'INR',
        maxPerBooking: 4,
        salesStartAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        salesEndAt: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString(),
        isActive: true,
        available: 10,
      },
      {
        _id: '64b000000000000000000012',
        name: 'VIP',
        price: 250000,
        currency: 'INR',
        maxPerBooking: 2,
        salesStartAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        salesEndAt: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString(),
        isActive: true,
        available: 2,
      },
    ],
    status: 'PUBLISHED',
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeBooking(overrides: Partial<Booking> = {}): Booking {
  const event = makeEvent();
  return {
    _id: '64b000000000000000000021',
    bookingRef: 'BT-ABC123',
    status: 'PENDING_PAYMENT',
    event: {
      title: event.title,
      slug: event.slug,
      coverImageUrl: event.coverImageUrl,
      startDate: event.startDate,
      endDate: event.endDate,
      venue: { name: event.venue.name, city: event.venue.city },
      timezone: event.timezone,
    },
    items: [
      {
        ticketTypeId: '64b000000000000000000011',
        name: 'General',
        unitPrice: 100000,
        quantity: 1,
        subtotal: 100000,
      },
    ],
    attendees: [],
    subtotalAmount: 100000,
    discountAmount: 0,
    platformFeeAmount: 0,
    totalAmount: 100000,
    currency: 'INR',
    expiresAt: future(),
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeConfirmedBooking(overrides: Partial<Booking> = {}): Booking {
  return makeBooking({
    status: 'CONFIRMED',
    confirmedAt: new Date().toISOString(),
    attendees: [{ name: 'Alice Sharma', ticketCode: 'TKT-ABCD1234' }],
    ...overrides,
  });
}

function signIn() {
  setAuthSession({
    user: {
      _id: '64b000000000000000000031',
      name: 'Alice Sharma',
      email: 'alice@example.com',
      role: 'USER',
    },
    accessToken: 'test-access-token',
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
  getEventBySlug.mockResolvedValue({ event: makeEvent() });
});

async function fillAttendee(user: ReturnType<typeof userEvent.setup>, name = 'Alice Sharma') {
  const input = await screen.findByLabelText('Attendee 1 name');
  await user.type(input, name);
}

describe('CheckoutPage', () => {
  it('redirects guests to login with the checkout path as redirect', async () => {
    setAuthSession({ user: null, accessToken: null });
    renderApp('/checkout/test-music-night');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back' })
    ).toBeInTheDocument();
    expect(getLocation()).toBe('/login?redirect=%2Fcheckout%2Ftest-music-night');
  });

  it('shows booking unavailable when an event has no ticket tiers', async () => {
    getEventBySlug.mockResolvedValue({ event: makeEvent({ ticketTypes: [] }) });
    renderApp('/checkout/test-music-night');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Booking unavailable' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reserve tickets' })).not.toBeInTheDocument();
  });

  it('renders the event summary, tier, quantity, attendee form, coupon and price breakdown', async () => {
    renderApp('/checkout/test-music-night');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Test Music Night' })
    ).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /General/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /VIP/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Attendee 1 name')).toBeInTheDocument();
    expect(screen.getByLabelText('Attendee 1 email (optional)')).toBeInTheDocument();
    expect(screen.getByLabelText('Coupon code (optional)')).toBeInTheDocument();
    expect(screen.getByText(/temporary hold for 10 minutes/i)).toBeInTheDocument();
    expect(screen.getByText('Total (estimated)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reserve tickets' })).toBeEnabled();
  });

  it('validates attendee names and adds an attendee field per ticket', async () => {
    const user = userEvent.setup();
    renderApp('/checkout/test-music-night');

    await screen.findByRole('heading', { level: 1, name: 'Test Music Night' });
    await user.click(screen.getByRole('button', { name: 'Increase quantity' }));
    expect(screen.getByLabelText('Attendee 2 name')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reserve tickets' }));
    expect(
      (await screen.findAllByText('Enter the attendee name (at least 2 characters).')).length
    ).toBe(2);
    expect(createBooking).not.toHaveBeenCalled();
  });

  it('reserves tickets, shows the countdown, and does not confirm from Stripe success alone', async () => {
    const user = userEvent.setup();
    const pending = makeBooking();
    createBooking.mockResolvedValue(pending);
    createPaymentIntent.mockResolvedValue({
      paymentId: '64b000000000000000000041',
      clientSecret: 'pi_test_secret',
      amount: 100000,
      currency: 'INR',
    });
    waitForBookingConfirmation.mockResolvedValueOnce({ booking: pending, settled: false });

    renderApp('/checkout/test-music-night');
    await fillAttendee(user);
    await user.click(screen.getByRole('button', { name: 'Reserve tickets' }));

    expect(await screen.findByText(/Reservation expires in/)).toBeInTheDocument();
    expect(screen.getByText(/BT-ABC123/)).toBeInTheDocument();
    expect(screen.getByText(/held temporarily and are not confirmed yet/i)).toBeInTheDocument();
    expect(createBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: '64b000000000000000000001',
        items: [{ ticketTypeId: '64b000000000000000000011', quantity: 1 }],
        attendees: [{ name: 'Alice Sharma' }],
      }),
      expect.any(String)
    );

    await user.click(screen.getByRole('button', { name: /Continue to payment/ }));
    expect(await screen.findByTestId('payment-step')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mock pay success' }));

    expect(await screen.findByText('Payment verification pending')).toBeInTheDocument();
    expect(screen.queryByText('Your tickets are confirmed')).not.toBeInTheDocument();

    // Backend confirms later; the retry check now shows the confirmed tickets.
    waitForBookingConfirmation.mockResolvedValueOnce({
      booking: makeConfirmedBooking(),
      settled: true,
    });
    await user.click(screen.getByRole('button', { name: 'Check status again' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Your tickets are confirmed' })
    ).toBeInTheDocument();
    expect(screen.getByText('TKT-ABCD1234')).toBeInTheDocument();
  });

  it('shows a payment failure with a retry action', async () => {
    const user = userEvent.setup();
    createBooking.mockResolvedValue(makeBooking());
    createPaymentIntent.mockResolvedValue({
      paymentId: '64b000000000000000000041',
      clientSecret: 'pi_test_secret',
      amount: 100000,
      currency: 'INR',
    });

    renderApp('/checkout/test-music-night');
    await fillAttendee(user);
    await user.click(screen.getByRole('button', { name: 'Reserve tickets' }));
    await user.click(await screen.findByRole('button', { name: /Continue to payment/ }));
    await user.click(await screen.findByRole('button', { name: 'Mock pay failure' }));

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Payment failed')).toBeInTheDocument();
    expect(within(alert).getByText(/Your card was declined/)).toBeInTheDocument();
    expect(within(alert).getByRole('button', { name: 'Try payment again' })).toBeEnabled();
  });

  it('shows the expired state when the payment intent request reports an expired hold', async () => {
    const user = userEvent.setup();
    createBooking.mockResolvedValue(makeBooking());
    getBookingDetail.mockResolvedValue(
      makeBooking({ status: 'EXPIRED', expiresAt: new Date(Date.now() - 1000).toISOString() })
    );
    createPaymentIntent.mockRejectedValue(
      new ApiError('Reservation has expired. Please start a new booking.', 409)
    );

    renderApp('/checkout/test-music-night');
    await fillAttendee(user);
    await user.click(screen.getByRole('button', { name: 'Reserve tickets' }));
    await user.click(await screen.findByRole('button', { name: /Continue to payment/ }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Reservation expired' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start a new booking' })).toBeInTheDocument();
  });

  it('confirms a free booking directly on the server without Stripe', async () => {
    const user = userEvent.setup();
    const freeBooking = makeBooking({
      subtotalAmount: 0,
      totalAmount: 0,
      items: [
        {
          ticketTypeId: '64b000000000000000000011',
          name: 'Free Entry',
          unitPrice: 0,
          quantity: 1,
          subtotal: 0,
        },
      ],
    });
    createBooking.mockResolvedValue(freeBooking);
    createPaymentIntent.mockResolvedValue({
      free: true,
      booking: makeConfirmedBooking({ subtotalAmount: 0, totalAmount: 0 }),
    });

    renderApp('/checkout/test-music-night');
    await fillAttendee(user);
    await user.click(screen.getByRole('button', { name: 'Reserve tickets' }));
    await user.click(await screen.findByRole('button', { name: 'Confirm free booking' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Your tickets are confirmed' })
    ).toBeInTheDocument();
    expect(waitForBookingConfirmation).not.toHaveBeenCalled();
  });

  it('applies a coupon preview from the server', async () => {
    const user = userEvent.setup();
    validateCoupon.mockResolvedValue({
      coupon: { code: 'SAVE10', discountType: 'PERCENTAGE', discountValue: 10 },
      subtotalAmount: 100000,
      discountAmount: 10000,
      platformFeeAmount: 0,
      totalAmount: 90000,
      currency: 'INR',
    });

    renderApp('/checkout/test-music-night');
    await screen.findByRole('heading', { level: 1, name: 'Test Music Night' });
    await user.type(screen.getByLabelText('Coupon code (optional)'), 'save10');
    await user.click(screen.getByRole('button', { name: 'Apply coupon' }));

    expect(await screen.findByText(/Coupon SAVE10 applied/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('−₹100')).toBeInTheDocument();
      expect(screen.getAllByText('₹900').length).toBeGreaterThanOrEqual(1);
    });
  });
});
