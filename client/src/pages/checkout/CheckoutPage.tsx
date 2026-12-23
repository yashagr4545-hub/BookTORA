import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  Tag,
  Ticket,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { EventImage } from '@/components/ui/EventImage';
import { PriceDisplay } from '@/components/ui/PriceDisplay';
import { Skeleton } from '@/components/ui/Skeleton';
import { PaymentStep } from '@/components/checkout/PaymentStep';
import { DemoPaymentPanel } from '@/components/checkout/DemoPaymentPanel';
import type { DemoPaymentPayload } from '@/services/payment.service';
import { ApiError } from '@/services/api';
import * as bookingService from '@/services/booking.service';
import * as eventService from '@/services/event.service';
import * as paymentService from '@/services/payment.service';
import type { CouponPreview } from '@/services/payment.service';
import type { Booking } from '@/types/booking';
import type { TicketType } from '@/types/event';
import { env } from '@/lib/env';
import { formatCountdown, useCountdown } from '@/hooks/useCountdown';
import {
  bookingStatusLabel,
  bookingStatusTone,
  createIdempotencyKey,
} from '@/utils/booking';
import {
  formatCurrency,
  formatEventDate,
  formatEventTimeRange,
} from '@/utils/format';
import { cn } from '@/utils/cn';

type Phase =
  | 'form'
  | 'creating'
  | 'review'
  | 'starting-payment'
  | 'payment'
  | 'demo-payment'
  | 'demo-processing'
  | 'verifying'
  | 'verification-pending'
  | 'success'
  | 'failed'
  | 'expired'
  | 'unavailable';

interface AttendeeForm {
  name: string;
  email: string;
}

const PAYMENT_PHASES: Phase[] = ['review', 'starting-payment', 'payment', 'failed'];

const inputClass =
  'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200';

function CheckoutSkeleton() {
  return (
    <div className="container-page py-8" role="status" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading checkout</span>
      <Skeleton className="h-4 w-40" />
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <Skeleton className="h-9 w-2/3" />
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-52 w-full rounded-2xl" />
        </div>
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    </div>
  );
}

function StatusPanel({
  tone,
  icon,
  title,
  children,
}: {
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  const toneClasses = {
    success: 'border-emerald-200 bg-emerald-50/70 text-emerald-700',
    warning: 'border-amber-200 bg-amber-50/70 text-amber-700',
    danger: 'border-rose-200 bg-rose-50/70 text-rose-700',
    neutral: 'border-slate-200 bg-slate-50 text-slate-700',
  }[tone];

  return (
    <section className="container-page py-12">
      <div
        role={tone === 'success' ? 'status' : 'alert'}
        className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-card sm:p-10"
      >
        <span
          className={cn(
            'mx-auto mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl border',
            toneClasses
          )}
        >
          {icon}
        </span>
        <h1 className="text-2xl font-extrabold tracking-tight text-navy-950 sm:text-3xl">{title}</h1>
        <div className="mt-3 space-y-3 text-sm leading-relaxed text-slate-600">{children}</div>
      </div>
    </section>
  );
}

function tierAvailability(tier: TicketType): { selectable: boolean; reason: string | null } {
  const now = Date.now();
  const start = new Date(tier.salesStartAt).getTime();
  const end = new Date(tier.salesEndAt).getTime();
  if (!tier.isActive) return { selectable: false, reason: 'Not on sale' };
  if (tier.available <= 0) return { selectable: false, reason: 'Sold out' };
  if (Number.isFinite(start) && now < start) return { selectable: false, reason: 'Sales not started' };
  if (Number.isFinite(end) && now > end) return { selectable: false, reason: 'Sales ended' };
  return { selectable: true, reason: null };
}

function PriceBreakdown({ booking }: { booking: Booking }) {
  return (
    <dl className="space-y-2.5 text-sm">
      <div className="flex items-center justify-between gap-3">
        <dt className="text-slate-600">Subtotal</dt>
        <dd className="font-semibold text-navy-950 tabular-nums">
          {formatCurrency(booking.subtotalAmount, booking.currency)}
        </dd>
      </div>
      {booking.discountAmount > 0 && (
        <div className="flex items-center justify-between gap-3">
          <dt className="text-slate-600">
            Coupon discount{booking.couponCode ? ` (${booking.couponCode})` : ''}
          </dt>
          <dd className="font-semibold text-emerald-700 tabular-nums">
            −{formatCurrency(booking.discountAmount, booking.currency)}
          </dd>
        </div>
      )}
      {booking.platformFeeAmount > 0 && (
        <div className="flex items-center justify-between gap-3">
          <dt className="text-slate-600">Platform fee</dt>
          <dd className="font-semibold text-navy-950 tabular-nums">
            {formatCurrency(booking.platformFeeAmount, booking.currency)}
          </dd>
        </div>
      )}
      <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-3">
        <dt className="font-bold text-navy-950">Total</dt>
        <dd className="text-lg font-extrabold text-navy-950 tabular-nums">
          {formatCurrency(booking.totalAmount, booking.currency)}
        </dd>
      </div>
    </dl>
  );
}

export function CheckoutPage() {
  const { slug = '' } = useParams();
  const queryClient = useQueryClient();

  const eventQuery = useQuery({
    queryKey: ['events', 'detail', slug],
    queryFn: () => eventService.getEventBySlug(slug),
    enabled: Boolean(slug),
  });

  const [phase, setPhase] = useState<Phase>('form');
  const [selectedTierId, setSelectedTierId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [attendees, setAttendees] = useState<AttendeeForm[]>([{ name: '', email: '' }]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<CouponPreview | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>(createIdempotencyKey());

  const event = eventQuery.data?.event;

  useEffect(() => {
    if (!event || selectedTierId) return;
    const first =
      event.ticketTypes.find((tier) => tierAvailability(tier).selectable) ?? event.ticketTypes[0];
    if (first) setSelectedTierId(first._id);
  }, [event, selectedTierId]);

  useEffect(() => {
    setAttendees((previous) => {
      const next = previous.slice(0, quantity);
      while (next.length < quantity) next.push({ name: '', email: '' });
      return next;
    });
  }, [quantity]);

  const selectedTier = useMemo(
    () => event?.ticketTypes.find((tier) => tier._id === selectedTierId) ?? null,
    [event, selectedTierId]
  );

  const awaitingPayment = booking?.status === 'PENDING_PAYMENT';
  const countdownActive = Boolean(
    awaitingPayment && booking && PAYMENT_PHASES.includes(phase)
  );
  const secondsLeft = useCountdown(booking?.expiresAt, countdownActive);

  /* ---------------------------------------------------------------------- */
  /* Handlers                                                               */
  /* ---------------------------------------------------------------------- */

  function resetCouponPreview() {
    setAppliedCoupon(null);
    setCouponError(null);
  }

  function handleTierChange(tierId: string) {
    if (tierId === selectedTierId || !event) return;
    const tier = event.ticketTypes.find((item) => item._id === tierId);
    if (!tier || !tierAvailability(tier).selectable) return;
    setSelectedTierId(tierId);
    const max = Math.max(1, Math.min(tier.maxPerBooking, Math.max(1, tier.available)));
    if (quantity > max) setQuantity(max);
    resetCouponPreview();
    setFieldErrors({});
    setFormError(null);
  }

  function changeQuantity(next: number) {
    if (!selectedTier) return;
    const max = Math.max(1, Math.min(selectedTier.maxPerBooking, Math.max(1, selectedTier.available)));
    const clamped = Math.min(Math.max(1, next), max);
    if (clamped === quantity) return;
    setQuantity(clamped);
    resetCouponPreview();
    setFormError(null);
  }

  function updateAttendee(index: number, field: keyof AttendeeForm, value: string) {
    setAttendees((previous) =>
      previous.map((attendee, i) => (i === index ? { ...attendee, [field]: value } : attendee))
    );
    setFieldErrors((previous) => {
      const next = { ...previous };
      delete next[`attendee-${index}-${field}`];
      return next;
    });
  }

  async function handleApplyCoupon() {
    if (!event || !selectedTier) return;
    const code = couponInput.trim().toUpperCase();
    setCouponError(null);
    if (!code) {
      setCouponError('Enter a coupon code.');
      return;
    }
    setCouponLoading(true);
    try {
      const preview = await paymentService.validateCoupon({
        code,
        eventId: event._id,
        items: [{ ticketTypeId: selectedTier._id, quantity }],
      });
      setAppliedCoupon(preview);
      setCouponInput(preview.coupon.code);
    } catch (error) {
      setAppliedCoupon(null);
      setCouponError(error instanceof ApiError ? error.message : 'Coupon could not be applied.');
    } finally {
      setCouponLoading(false);
    }
  }

  function removeCoupon() {
    setAppliedCoupon(null);
    setCouponInput('');
    setCouponError(null);
  }

  function validateForm(): boolean {
    const errors: Record<string, string> = {};

    if (!selectedTier) {
      errors.ticket = 'Select a ticket tier.';
    } else {
      const availability = tierAvailability(selectedTier);
      if (!availability.selectable) {
        errors.ticket = `This ticket tier is not available (${availability.reason ?? 'unavailable'}).`;
      } else if (!Number.isInteger(quantity) || quantity < 1) {
        errors.quantity = 'Choose at least one ticket.';
      } else if (quantity > selectedTier.maxPerBooking) {
        errors.quantity = `You can book up to ${selectedTier.maxPerBooking} tickets of this tier.`;
      } else if (quantity > selectedTier.available) {
        errors.quantity = `Only ${selectedTier.available} tickets are left for this tier.`;
      }
    }

    attendees.forEach((attendee, index) => {
      const name = attendee.name.trim();
      const email = attendee.email.trim();
      if (name.length < 2) {
        errors[`attendee-${index}-name`] = 'Enter the attendee name (at least 2 characters).';
      } else if (name.length > 80) {
        errors[`attendee-${index}-name`] = 'Name must be 80 characters or fewer.';
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errors[`attendee-${index}-email`] = 'Enter a valid email address or leave it blank.';
      }
    });

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleCreateReservation(submitEvent: FormEvent) {
    submitEvent.preventDefault();
    if (!event || !selectedTier || phase === 'creating') return;

    setFormError(null);
    setCouponError(null);
    if (!validateForm()) return;

    setPhase('creating');
    try {
      let couponCode: string | undefined;
      const typed = couponInput.trim().toUpperCase();
      if (typed) {
        if (appliedCoupon && appliedCoupon.coupon.code === typed) {
          couponCode = appliedCoupon.coupon.code;
        } else {
          const preview = await paymentService.validateCoupon({
            code: typed,
            eventId: event._id,
            items: [{ ticketTypeId: selectedTier._id, quantity }],
          });
          setAppliedCoupon(preview);
          couponCode = preview.coupon.code;
        }
      }

      const created = await bookingService.createBooking(
        {
          eventId: event._id,
          items: [{ ticketTypeId: selectedTier._id, quantity }],
          ...(couponCode ? { couponCode } : {}),
          attendees: attendees.map((attendee) => ({
            name: attendee.name.trim(),
            ...(attendee.email.trim() ? { email: attendee.email.trim().toLowerCase() } : {}),
          })),
        },
        idempotencyKeyRef.current
      );

      setBooking(created);
      setClientSecret(null);
      setPaymentError(null);
      setPhase('review');
      void queryClient.invalidateQueries({ queryKey: ['events', 'detail', slug] });
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : 'Could not create your reservation. Please try again.';
      if (/coupon/i.test(message)) setCouponError(message);
      else setFormError(message);
      if (error instanceof ApiError && error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: ['events', 'detail', slug] });
      }
      setPhase('form');
    }
  }

  const verifyBookingStatus = useCallback(
    async (bookingRef: string) => {
      try {
        const result = await paymentService.waitForBookingConfirmation(bookingRef);
        setBooking(result.booking);
        if (result.booking.status === 'CONFIRMED') {
          setClientSecret(null);
          setPaymentError(null);
          setPhase('success');
          void queryClient.invalidateQueries({ queryKey: ['bookings'] });
          return;
        }
        if (result.booking.status === 'EXPIRED' || result.booking.status === 'CANCELLED') {
          setClientSecret(null);
          setPhase('expired');
          return;
        }
        if (result.booking.status === 'REFUNDED') {
          setClientSecret(null);
          setPhase('unavailable');
          return;
        }
        // Still PENDING_PAYMENT after polling: never show confirmed yet.
        setPhase('verification-pending');
      } catch {
        setPhase('verification-pending');
      }
    },
    [queryClient]
  );

  const expireCurrentBooking = useCallback(async () => {
    if (!booking) {
      setPhase('expired');
      return;
    }
    try {
      const fresh = await bookingService.getBookingDetail(booking.bookingRef);
      setBooking(fresh);
      if (fresh.status === 'CONFIRMED') {
        setClientSecret(null);
        setPhase('success');
        return;
      }
    } catch {
      // Keep the previous booking object; the hold is treated as expired.
    }
    setClientSecret(null);
    setPhase('expired');
  }, [booking]);

  useEffect(() => {
    if (secondsLeft !== 0 || !booking || booking.status !== 'PENDING_PAYMENT') return undefined;
    if (!PAYMENT_PHASES.includes(phase)) return undefined;

    let cancelled = false;
    (async () => {
      let fresh: Booking | null = null;
      try {
        fresh = await bookingService.getBookingDetail(booking.bookingRef);
      } catch {
        fresh = null;
      }
      if (cancelled) return;
      if (fresh?.status === 'CONFIRMED') {
        setBooking(fresh);
        setClientSecret(null);
        setPhase('success');
        return;
      }
      // The API contract: PENDING_PAYMENT past expiresAt is treated as expired.
      if (fresh) setBooking(fresh);
      setClientSecret(null);
      setPhase('expired');
    })();

    return () => {
      cancelled = true;
    };
  }, [secondsLeft, booking, phase]);

  async function handleStartPayment() {
    if (!booking) return;
    setPaymentError(null);
    // Check payment config first to determine if demo payments are available.
    try {
      const config = await paymentService.getPaymentConfig();
      if (config?.demoPaymentsEnabled) {
        setPhase('demo-payment');
        return;
      }
    } catch {
      // Fall through to Stripe flow if config fetch fails.
    }
    setPhase('starting-payment');
    try {
      const result = await paymentService.createPaymentIntent(booking._id);
      if (result.free) {
        setBooking(result.booking);
        if (result.booking.status === 'CONFIRMED') {
          setPhase('success');
          void queryClient.invalidateQueries({ queryKey: ['bookings'] });
          return;
        }
        setPhase('review');
        return;
      }
      setClientSecret(result.clientSecret);
      setPhase('payment');
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && /expired/i.test(error.message)) {
        await expireCurrentBooking();
        return;
      }
      setPaymentError(
        error instanceof ApiError ? error.message : 'Could not start payment. Please try again.'
      );
      setPhase('failed');
    }
  }

  /**
   * Fetch payment config and start the demo payment flow if available.
   * Shows DemoPaymentPanel when demo payments are enabled on the server.
   */
  /**
   * Confirm the demo payment after the user selects a method.
   * Validates input, calls the backend, and shows success or error.
   */
async function confirmDemoPayment(bookingId: string, amount: number, currency: string, payload: DemoPaymentPayload) {
    setPhase('demo-processing');
    setPaymentError(null);
    try {
      const result = await paymentService.confirmDemoPayment(bookingId, amount, currency, payload);
      setBooking(result.booking);
      setClientSecret(null);
      if (result.alreadyConfirmed) {
        setPhase('success');
        void queryClient.invalidateQueries({ queryKey: ['bookings'] });
        return;
      }
      setPhase('success');
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
    } catch (error) {
      setPhase('demo-payment');
      setPaymentError(
        error instanceof ApiError ? error.message : 'Demo payment failed. Please try again.'
      );
    }
  }

  function handleStripeSuccess() {
    if (!booking) return;
    setPaymentError(null);
    setPhase('verifying');
    void verifyBookingStatus(booking.bookingRef);
  }

  function handleStripeError(message: string) {
    setPaymentError(message);
    setPhase('failed');
  }

  async function handleCancelReservation() {
    if (!booking || booking.status !== 'PENDING_PAYMENT') return;
    setPaymentError(null);
    try {
      const result = await bookingService.cancelBooking(booking.bookingRef);
      if (result.booking.status === 'CANCELLED') {
        setBooking(null);
        setClientSecret(null);
        setPhase('form');
        idempotencyKeyRef.current = createIdempotencyKey();
        void queryClient.invalidateQueries({ queryKey: ['events', 'detail', slug] });
        void queryClient.invalidateQueries({ queryKey: ['bookings'] });
      }
    } catch (error) {
      setPaymentError(
        error instanceof ApiError ? error.message : 'Could not cancel the reservation.'
      );
    }
  }

  function startNewBooking() {
    setBooking(null);
    setClientSecret(null);
    setPaymentError(null);
    setFormError(null);
    setFieldErrors({});
    setPhase('form');
    idempotencyKeyRef.current = createIdempotencyKey();
    void eventQuery.refetch();
  }

  /* ---------------------------------------------------------------------- */
  /* Early states                                                           */
  /* ---------------------------------------------------------------------- */

  const backLink = (
    <Link
      to={event ? `/events/${encodeURIComponent(event.slug)}` : '/events'}
      className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 transition hover:text-violet-700"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      Back to event
    </Link>
  );

  if (eventQuery.isPending) return <CheckoutSkeleton />;

  if (eventQuery.isError) {
    if (eventQuery.error instanceof ApiError && eventQuery.error.status === 404) {
      return (
        <StatusPanel
          tone="neutral"
          icon={<XCircle className="h-7 w-7" aria-hidden="true" />}
          title="Event not found"
        >
          <p>This event does not exist or is not available for booking.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <ButtonLink to="/events">Explore events</ButtonLink>
            <ButtonLink to="/" variant="secondary">
              Back to home
            </ButtonLink>
          </div>
        </StatusPanel>
      );
    }
    return (
      <div className="container-page py-12">
        <ErrorState
          title="Checkout could not be loaded"
          message={
            eventQuery.error instanceof Error
              ? eventQuery.error.message
              : 'Please try again in a moment.'
          }
          onRetry={() => {
            void eventQuery.refetch();
          }}
        />
      </div>
    );
  }

  if (!event) return <CheckoutSkeleton />;

  if (event.ticketTypes.length === 0) {
    return (
      <StatusPanel
        tone="warning"
        icon={<AlertCircle className="h-7 w-7" aria-hidden="true" />}
        title="Booking unavailable"
      >
        <p>This event has no ticket tiers available for booking right now.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <ButtonLink to="/events">Browse events</ButtonLink>
          <ButtonLink to={`/events/${encodeURIComponent(event.slug)}`} variant="secondary">
            Back to event
          </ButtonLink>
        </div>
      </StatusPanel>
    );
  }

  if (event.isSoldOut && !booking) {
    return (
      <StatusPanel
        tone="warning"
        icon={<Ticket className="h-7 w-7" aria-hidden="true" />}
        title="Booking unavailable"
      >
        <p>Every ticket tier for this event is currently sold out.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <ButtonLink to="/events">Explore other events</ButtonLink>
          <ButtonLink to={`/events/${encodeURIComponent(event.slug)}`} variant="secondary">
            Back to event
          </ButtonLink>
        </div>
      </StatusPanel>
    );
  }

  /* ---------------------------------------------------------------------- */
  /* Terminal / post-payment states                                         */
  /* ---------------------------------------------------------------------- */

  if (phase === 'success' && booking && booking.status === 'CONFIRMED') {
    const tickets = booking.attendees.filter((attendee) => Boolean(attendee.ticketCode));
    return (
      <section className="container-page py-10">
        <div className="mx-auto max-w-3xl">
          <div
            role="status"
            className="rounded-3xl border border-emerald-200 bg-white p-7 shadow-card sm:p-9"
          >
            <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
              <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
              </span>
              <div>
                <Badge tone="success">Booking confirmed</Badge>
                <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-navy-950 sm:text-3xl">
                  Your tickets are confirmed
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  Payment was verified by our server for booking{' '}
                  <span className="font-semibold text-navy-950">{booking.bookingRef}</span>.
                </p>
              </div>
            </div>

            <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-5">
              <h2 className="text-base font-bold text-navy-950">{booking.event.title}</h2>
              <p className="mt-1 text-sm text-slate-600">
                {formatEventDate(booking.event.startDate, booking.event.timezone)}
                {booking.event.venue?.name ? ` · ${booking.event.venue.name}` : ''}
                {booking.event.venue?.city ? `, ${booking.event.venue.city}` : ''}
              </p>
              <div className="mt-4">
                <PriceBreakdown booking={booking} />
              </div>
              {booking.couponCode && (
                <p className="mt-2 text-xs text-slate-500">
                  Coupon applied: <span className="font-semibold">{booking.couponCode}</span>
                </p>
              )}
            </div>

            {tickets.length > 0 && (
              <div className="mt-6">
                <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
                  <Ticket className="h-4 w-4 text-violet-600" aria-hidden="true" />
                  Your tickets
                </h2>
                <ul className="mt-3 space-y-2.5">
                  {tickets.map((ticket, index) => (
                    <li
                      key={ticket.ticketCode ?? index}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-navy-950">
                          {ticket.name || 'Attendee'}
                        </p>
                        {ticket.email && <p className="text-xs text-slate-500">{ticket.email}</p>}
                      </div>
                      <code className="rounded-lg bg-violet-50 px-2.5 py-1 text-sm font-bold tracking-wide text-violet-700">
                        {ticket.ticketCode}
                      </code>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-7 flex flex-wrap gap-3">
              <ButtonLink to={`/account/bookings/${encodeURIComponent(booking.bookingRef)}`}>
                View booking
              </ButtonLink>
              <ButtonLink to="/account/bookings" variant="secondary">
                My bookings
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (phase === 'expired') {
    return (
      <StatusPanel
        tone="danger"
        icon={<Clock className="h-7 w-7" aria-hidden="true" />}
        title="Reservation expired"
      >
        <p>
          The temporary hold
          {booking ? ` for ${booking.bookingRef}` : ''} has expired and the reserved tickets were
          released. No payment was confirmed.
        </p>
        <p>You can start a new booking if tickets are still available.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Button onClick={startNewBooking}>Start a new booking</Button>
          <ButtonLink to={`/events/${encodeURIComponent(event.slug)}`} variant="secondary">
            Back to event
          </ButtonLink>
        </div>
      </StatusPanel>
    );
  }

  if (phase === 'unavailable') {
    return (
      <StatusPanel
        tone="warning"
        icon={<AlertCircle className="h-7 w-7" aria-hidden="true" />}
        title="Booking unavailable"
      >
        <p>This booking can no longer be paid or confirmed.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Button onClick={startNewBooking}>Start a new booking</Button>
          <ButtonLink to="/events" variant="secondary">
            Explore events
          </ButtonLink>
        </div>
      </StatusPanel>
    );
  }

  /* ---------------------------------------------------------------------- */
  /* Reservation / payment states                                           */
  /* ---------------------------------------------------------------------- */

  const hasActiveReservation =
    booking && booking.status === 'PENDING_PAYMENT' && phase !== 'form' && phase !== 'creating';

  if (hasActiveReservation && booking) {
    const countdownText =
      secondsLeft !== null ? formatCountdown(secondsLeft) : null;

    return (
      <section className="container-page py-8">
        <div className="mb-5">{backLink}</div>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold tracking-[0.16em] text-violet-600 uppercase">
                    Reservation {booking.bookingRef}
                  </p>
                  <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-navy-950">
                    {event.title}
                  </h1>
                </div>
                <Badge tone={bookingStatusTone(booking.status)}>
                  {bookingStatusLabel(booking.status)}
                </Badge>
              </div>

              <div
                role="status"
                className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3"
              >
                <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                  {countdownText
                    ? `Reservation expires in ${countdownText}`
                    : 'Checking reservation time...'}
                </p>
                <p className="text-xs text-amber-800">
                  Your tickets are held temporarily and are not confirmed yet.
                </p>
              </div>

              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-bold tracking-wide text-slate-500 uppercase">
                    Date
                  </dt>
                  <dd className="mt-1 flex items-center gap-1.5 font-semibold text-navy-950">
                    <CalendarDays className="h-4 w-4 text-violet-600" aria-hidden="true" />
                    {formatEventDate(booking.event.startDate, booking.event.timezone)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-bold tracking-wide text-slate-500 uppercase">
                    Venue
                  </dt>
                  <dd className="mt-1 flex items-center gap-1.5 font-semibold text-navy-950">
                    <MapPin className="h-4 w-4 text-violet-600" aria-hidden="true" />
                    {booking.event.venue?.name ?? 'Venue'}
                    {booking.event.venue?.city ? `, ${booking.event.venue.city}` : ''}
                  </dd>
                </div>
              </dl>
            </div>

            {phase === 'verifying' && (
              <div
                role="status"
                className="rounded-2xl border border-violet-200 bg-violet-50 p-6 text-sm text-navy-900"
              >
                <p className="flex items-center gap-2 font-bold">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Verifying your payment...
                </p>
                <p className="mt-2 leading-relaxed text-slate-600">
                  Stripe returned a result, but your booking is confirmed only after our server
                  verifies the payment. This usually takes a few seconds. Keep this page open.
                </p>
              </div>
            )}

            {phase === 'verification-pending' && (
              <div
                role="status"
                className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-navy-900"
              >
                <p className="font-bold">Payment verification pending</p>
                <p className="mt-2 leading-relaxed text-slate-600">
                  We have not received final confirmation from the payment provider yet. Your
                  booking is not confirmed. Check the status again in a moment, or look at your
                  booking page later.
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button
                    size="sm"
                    onClick={() => {
                      setPhase('verifying');
                      void verifyBookingStatus(booking.bookingRef);
                    }}
                  >
                    Check status again
                  </Button>
                  <ButtonLink
                    to={`/account/bookings/${encodeURIComponent(booking.bookingRef)}`}
                    variant="secondary"
                    size="sm"
                  >
                    View booking
                  </ButtonLink>
                </div>
              </div>
            )}

            {phase === 'failed' && (
              <div
                role="alert"
                className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-navy-900"
              >
                <p className="flex items-center gap-2 font-bold text-rose-700">
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  Payment failed
                </p>
                <p className="mt-2 leading-relaxed text-slate-700">
                  {paymentError ?? 'Your payment could not be completed.'} Your reservation is
                  still held until the countdown ends, so you can try again.
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button size="sm" onClick={() => void handleStartPayment()} disabled={!awaitingPayment}>
                    Try payment again
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setPaymentError(null);
                      setClientSecret(null);
                      setPhase('review');
                    }}
                  >
                    Pay later
                  </Button>
                </div>
              </div>
            )}

            {(phase === 'review' || phase === 'starting-payment') && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
                <h2 className="flex items-center gap-2 text-lg font-bold text-navy-950">
                  <CreditCard className="h-5 w-5 text-violet-600" aria-hidden="true" />
                  Pay for your reservation
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Your tickets stay reserved for a limited time. Complete payment before the
                  countdown ends. If the hold expires, the tickets are released automatically.
                </p>
                {paymentError && (
                  <p
                    role="alert"
                    className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"
                  >
                    {paymentError}
                  </p>
                )}
                <div className="mt-5 flex flex-wrap gap-3">
                  <Button
                    size="lg"
                    onClick={() => void handleStartPayment()}
                    disabled={phase === 'starting-payment'}
                  >
                    {phase === 'starting-payment' ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Preparing secure payment...
                      </>
                    ) : booking.totalAmount === 0 ? (
                      'Confirm free booking'
                    ) : (
                      `Continue to payment · ${formatCurrency(booking.totalAmount, booking.currency)}`
                    )}
                  </Button>
                  <Button variant="secondary" size="lg" onClick={() => void handleCancelReservation()}>
                    Cancel reservation
                  </Button>
                </div>
                <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  Card details are entered on Stripe&apos;s secure payment form. BOOKTORA never
                  stores card numbers or CVC.
                </p>
              </div>
            )}

            {phase === 'payment' && clientSecret && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
                <h2 className="flex items-center gap-2 text-lg font-bold text-navy-950">
                  <CreditCard className="h-5 w-5 text-violet-600" aria-hidden="true" />
                  Complete payment
                </h2>
                <p className="mt-2 mb-5 text-sm leading-relaxed text-slate-600">
                  Booking is confirmed only after our server verifies the payment with Stripe.
                </p>
                <PaymentStep
                  clientSecret={clientSecret}
                  publishableKey={env.stripePublishableKey}
                  amount={booking.totalAmount}
                  currency={booking.currency}
                  onSuccess={handleStripeSuccess}
                  onError={handleStripeError}
                />
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setClientSecret(null);
                      setPaymentError(null);
                      setPhase('review');
                    }}
                  >
                    Pay later
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => void handleCancelReservation()}>
                    Cancel reservation
                  </Button>
                </div>
              </div>
            )}

            {phase === 'demo-payment' && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
                <h2 className="flex items-center gap-2 text-lg font-bold text-navy-950">
                  <CreditCard className="h-5 w-5 text-violet-600" aria-hidden="true" />
                  Demo payment
                </h2>
                <p className="mt-2 mb-5 text-sm leading-relaxed text-slate-600">
                  This is a development-only demo payment. No real money is charged. Your
                  booking is confirmed only after the server verifies the payment.
                </p>
                {paymentError && (
                  <p
                    role="alert"
                    className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"
                  >
                    {paymentError}
                  </p>
                )}
                <DemoPaymentPanel
                  amount={booking.totalAmount}
                  currency={booking.currency}
                  onSubmit={(payload: DemoPaymentPayload) =>
                    void confirmDemoPayment(
                      booking._id,
                      booking.totalAmount,
                      booking.currency,
                      payload
                    )
                  }
                  disabled={false}
                />
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setPaymentError(null);
                      setPhase('review');
                    }}
                  >
                    Pay later
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => void handleCancelReservation()}>
                    Cancel reservation
                  </Button>
                </div>
              </div>
            )}

            {phase === 'demo-processing' && (
              <div
                role="status"
                className="rounded-2xl border border-violet-200 bg-violet-50 p-6 text-sm text-navy-900"
              >
                <p className="flex items-center gap-2 font-bold">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Processing demo payment...
                </p>
                <p className="mt-2 leading-relaxed text-slate-600">
                  Your demo payment is being processed. The booking is confirmed only after
                  the server verifies the payment. Keep this page open.
                </p>
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-base font-bold text-navy-950">Ticket details</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {booking.items.map((item) => (
                  <li key={item.ticketTypeId} className="flex items-center justify-between gap-3">
                    <span className="text-slate-700">
                      {item.name} × {item.quantity}
                    </span>
                    <span className="font-semibold text-navy-950 tabular-nums">
                      {formatCurrency(item.subtotal, booking.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <aside aria-label="Order summary" className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-lift">
              <h2 className="text-lg font-bold text-navy-950">Booking summary</h2>
              <div className="mt-4 overflow-hidden rounded-xl bg-navy-950">
                <EventImage
                  src={event.coverImageUrl}
                  alt={`${event.title} cover`}
                  className="aspect-[16/9] w-full object-cover"
                />
              </div>
              <p className="mt-3 font-bold text-navy-950">{booking.event.title}</p>
              <p className="mt-1 text-xs text-slate-500">
                {formatEventDate(booking.event.startDate, booking.event.timezone)}
                {formatEventTimeRange(
                  booking.event.startDate,
                  booking.event.endDate,
                  booking.event.timezone
                )
                  ? ` · ${formatEventTimeRange(
                      booking.event.startDate,
                      booking.event.endDate,
                      booking.event.timezone
                    )}`
                  : ''}
              </p>

              <div className="mt-4 border-t border-slate-100 pt-4">
                <PriceBreakdown booking={booking} />
              </div>

              <p className="mt-4 text-center text-[11px] leading-relaxed text-slate-500">
                Totals are calculated by the server. No extra charges are added at payment.
              </p>
            </div>
          </aside>
        </div>
      </section>
    );
  }

  /* ---------------------------------------------------------------------- */
  /* Booking form                                                           */
  /* ---------------------------------------------------------------------- */

  const typedCoupon = couponInput.trim().toUpperCase();
  const previewSubtotal = selectedTier ? selectedTier.price * quantity : 0;
  const previewDiscount =
    appliedCoupon && appliedCoupon.coupon.code === typedCoupon ? appliedCoupon.discountAmount : 0;
  const previewFee =
    appliedCoupon && appliedCoupon.coupon.code === typedCoupon
      ? appliedCoupon.platformFeeAmount
      : 0;
  const previewTotal = appliedCoupon
    ? appliedCoupon.totalAmount
    : Math.max(0, previewSubtotal - previewDiscount + previewFee);

  return (
    <section className="container-page py-8">
      <div className="mb-5">{backLink}</div>

      <div className="mb-6">
        <Badge tone="violet">Checkout</Badge>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-navy-950 sm:text-4xl">
          {event.title}
        </h1>
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="h-4 w-4 text-violet-600" aria-hidden="true" />
            {formatEventDate(event.startDate, event.timezone)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="h-4 w-4 text-violet-600" aria-hidden="true" />
            {event.venue.name}, {event.venue.city}
          </span>
        </p>
      </div>

      <form
        onSubmit={handleCreateReservation}
        noValidate
        className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]"
      >
        <div className="min-w-0 space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="text-lg font-bold text-navy-950">1. Choose your ticket tier</h2>
            {fieldErrors.ticket && (
              <p role="alert" className="mt-2 text-sm font-medium text-rose-600">
                {fieldErrors.ticket}
              </p>
            )}
            <fieldset className="mt-4 space-y-3">
              <legend className="sr-only">Ticket tier</legend>
              {event.ticketTypes.map((tier) => {
                const availability = tierAvailability(tier);
                const checked = tier._id === selectedTierId;
                return (
                  <label
                    key={tier._id}
                    className={cn(
                      'flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-4 transition',
                      checked
                        ? 'border-violet-400 bg-violet-50/60 ring-2 ring-violet-200'
                        : 'border-slate-200 bg-white hover:border-slate-300',
                      !availability.selectable && 'cursor-not-allowed opacity-60'
                    )}
                  >
                    <span className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="ticket-tier"
                        value={tier._id}
                        checked={checked}
                        disabled={!availability.selectable}
                        onChange={() => handleTierChange(tier._id)}
                        className="mt-1 h-4 w-4 accent-violet-600"
                      />
                      <span>
                        <span className="block text-sm font-bold text-navy-950">{tier.name}</span>
                        {tier.description && (
                          <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
                            {tier.description}
                          </span>
                        )}
                        <span className="mt-1 block text-xs text-slate-500">
                          {availability.selectable
                            ? `Up to ${tier.maxPerBooking} per booking${
                                tier.available <= 20 ? ` · ${tier.available} left` : ''
                              }`
                            : availability.reason}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <PriceDisplay amount={tier.price} currency={tier.currency} size="sm" />
                    </span>
                  </label>
                );
              })}
            </fieldset>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="text-lg font-bold text-navy-950">2. Tickets and attendees</h2>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div>
                <p className="text-sm font-semibold text-navy-950">Quantity</p>
                <p className="text-xs text-slate-500">
                  {selectedTier
                    ? `${selectedTier.name} · up to ${selectedTier.maxPerBooking} per booking`
                    : 'Select a tier first'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-9 w-9 px-0"
                  aria-label="Decrease quantity"
                  disabled={!selectedTier || quantity <= 1}
                  onClick={() => changeQuantity(quantity - 1)}
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </Button>
                <span
                  aria-live="polite"
                  aria-label={`Ticket quantity ${quantity}`}
                  className="w-9 text-center text-base font-bold text-navy-950 tabular-nums"
                >
                  {quantity}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-9 w-9 px-0"
                  aria-label="Increase quantity"
                  disabled={
                    !selectedTier ||
                    !tierAvailability(selectedTier).selectable ||
                    quantity >=
                      Math.min(selectedTier.maxPerBooking, Math.max(1, selectedTier.available))
                  }
                  onClick={() => changeQuantity(quantity + 1)}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
            {fieldErrors.quantity && (
              <p role="alert" className="mt-2 text-sm font-medium text-rose-600">
                {fieldErrors.quantity}
              </p>
            )}

            <div className="mt-5 space-y-4">
              {attendees.map((attendee, index) => (
                <fieldset
                  key={index}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <legend className="px-1 text-xs font-bold tracking-wide text-slate-500 uppercase">
                    Ticket {index + 1}
                  </legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor={`attendee-${index}-name`}
                        className="text-sm font-semibold text-navy-950"
                      >
                        Attendee {index + 1} name
                      </label>
                      <input
                        id={`attendee-${index}-name`}
                        name={`attendee-${index}-name`}
                        type="text"
                        autoComplete={index === 0 ? 'name' : 'off'}
                        value={attendee.name}
                        onChange={(changeEvent) =>
                          updateAttendee(index, 'name', changeEvent.target.value)
                        }
                        aria-invalid={Boolean(fieldErrors[`attendee-${index}-name`])}
                        aria-describedby={
                          fieldErrors[`attendee-${index}-name`]
                            ? `attendee-${index}-name-error`
                            : undefined
                        }
                        className={inputClass}
                      />
                      {fieldErrors[`attendee-${index}-name`] && (
                        <p
                          id={`attendee-${index}-name-error`}
                          role="alert"
                          className="mt-1 text-xs font-medium text-rose-600"
                        >
                          {fieldErrors[`attendee-${index}-name`]}
                        </p>
                      )}
                    </div>
                    <div>
                      <label
                        htmlFor={`attendee-${index}-email`}
                        className="text-sm font-semibold text-navy-950"
                      >
                        Attendee {index + 1} email (optional)
                      </label>
                      <input
                        id={`attendee-${index}-email`}
                        name={`attendee-${index}-email`}
                        type="email"
                        autoComplete="off"
                        value={attendee.email}
                        onChange={(changeEvent) =>
                          updateAttendee(index, 'email', changeEvent.target.value)
                        }
                        aria-invalid={Boolean(fieldErrors[`attendee-${index}-email`])}
                        aria-describedby={
                          fieldErrors[`attendee-${index}-email`]
                            ? `attendee-${index}-email-error`
                            : undefined
                        }
                        className={inputClass}
                      />
                      {fieldErrors[`attendee-${index}-email`] && (
                        <p
                          id={`attendee-${index}-email-error`}
                          role="alert"
                          className="mt-1 text-xs font-medium text-rose-600"
                        >
                          {fieldErrors[`attendee-${index}-email`]}
                        </p>
                      )}
                    </div>
                  </div>
                </fieldset>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="flex items-center gap-2 text-lg font-bold text-navy-950">
              <Tag className="h-5 w-5 text-violet-600" aria-hidden="true" />
              3. Coupon code
            </h2>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <div className="min-w-[200px] flex-1">
                <label htmlFor="coupon-code" className="text-sm font-semibold text-navy-950">
                  Coupon code (optional)
                </label>
                <input
                  id="coupon-code"
                  name="couponCode"
                  type="text"
                  autoComplete="off"
                  value={couponInput}
                  onChange={(changeEvent) => {
                    setCouponInput(changeEvent.target.value.toUpperCase());
                    setCouponError(null);
                  }}
                  className={inputClass}
                />
              </div>
              <Button
                variant="secondary"
                onClick={() => void handleApplyCoupon()}
                disabled={couponLoading || !selectedTier || !couponInput.trim()}
              >
                {couponLoading ? 'Checking...' : 'Apply coupon'}
              </Button>
              {appliedCoupon && (
                <Button variant="ghost" onClick={removeCoupon}>
                  Remove
                </Button>
              )}
            </div>
            {couponError && (
              <p role="alert" className="mt-2 text-sm font-medium text-rose-600">
                {couponError}
              </p>
            )}
            {appliedCoupon && (
              <p
                role="status"
                className="mt-2 text-sm font-medium text-emerald-700"
              >
                Coupon {appliedCoupon.coupon.code} applied: you save{' '}
                {formatCurrency(appliedCoupon.discountAmount, appliedCoupon.currency)}.
              </p>
            )}
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
            >
              {formError}
            </div>
          )}
        </div>

        <aside aria-label="Booking summary" className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-lift">
            <h2 className="text-lg font-bold text-navy-950">Booking summary</h2>
            <div className="mt-4 overflow-hidden rounded-xl bg-navy-950">
              <EventImage
                src={event.coverImageUrl}
                alt={`${event.title} cover`}
                className="aspect-[16/9] w-full object-cover"
              />
            </div>
            <p className="mt-3 font-bold text-navy-950">{event.title}</p>
            <p className="mt-1 text-xs text-slate-500">
              {formatEventDate(event.startDate, event.timezone)}
              {formatEventTimeRange(event.startDate, event.endDate, event.timezone)
                ? ` · ${formatEventTimeRange(event.startDate, event.endDate, event.timezone)}`
                : ''}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {event.venue.name}, {event.venue.city}
            </p>

            <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-600">Ticket tier</span>
                <span className="font-semibold text-navy-950">
                  {selectedTier ? selectedTier.name : 'Not selected'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-600">Quantity</span>
                <span className="font-semibold text-navy-950">{quantity}</span>
              </div>
            </div>

            <div className="mt-4 border-t border-slate-100 pt-4">
              <dl className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-600">Subtotal (estimated)</dt>
                  <dd className="font-semibold text-navy-950 tabular-nums">
                    {formatCurrency(previewSubtotal, event.currency)}
                  </dd>
                </div>
                {previewDiscount > 0 && (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-600">
                      Coupon discount{appliedCoupon ? ` (${appliedCoupon.coupon.code})` : ''}
                    </dt>
                    <dd className="font-semibold text-emerald-700 tabular-nums">
                      −{formatCurrency(previewDiscount, event.currency)}
                    </dd>
                  </div>
                )}
                {previewFee > 0 && (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-600">Platform fee</dt>
                    <dd className="font-semibold text-navy-950 tabular-nums">
                      {formatCurrency(previewFee, event.currency)}
                    </dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-3">
                  <dt className="font-bold text-navy-950">Total (estimated)</dt>
                  <dd className="text-lg font-extrabold text-navy-950 tabular-nums">
                    {formatCurrency(previewTotal, event.currency)}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
                The final total is calculated by the server when you reserve. No extra charges are
                added beyond the amounts shown.
              </p>
            </div>

            <p className="mt-4 rounded-xl border border-violet-100 bg-violet-50 p-3 text-xs leading-relaxed text-navy-900">
              Reserving creates a temporary hold for 10 minutes. Tickets are confirmed only after
              payment is verified.
            </p>

            <Button
              type="submit"
              size="lg"
              className="mt-4 w-full"
              disabled={phase === 'creating' || !selectedTier}
            >
              {phase === 'creating' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Reserving tickets...
                </>
              ) : (
                'Reserve tickets'
              )}
            </Button>
          </div>
        </aside>
      </form>
    </section>
  );
}

export default CheckoutPage;
