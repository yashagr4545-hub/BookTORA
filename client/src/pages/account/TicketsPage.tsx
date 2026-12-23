import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { TicketCard } from '@/components/tickets/TicketCard';
import * as bookingService from '@/services/booking.service';
import { formatCurrency } from '@/utils/format';
import { Skeleton } from '@/components/ui/Skeleton';

export function TicketsPage() {
  const params = useParams<{ bookingRef?: string }>();
  const bookingRef = params.bookingRef || '';

  const { data: booking, isLoading, isError } = useQuery({
    queryKey: ['booking', 'tickets', bookingRef],
    queryFn: () => bookingService.getBookingTickets(bookingRef),
    enabled: !!bookingRef,
  });

  if (isLoading) {
    return (
      <section className="p-8">
        <div className="grid grid-cols-1 gap-4 max-w-4xl mx-auto">
          <Skeleton className="h-28" />
          <Skeleton className="h-14" />
        </div>
      </section>
    );
  }

  if (isError || !booking || !booking.tickets || booking.tickets.length === 0) {
    return (
      <section className="p-8">
        <div className="max-w-2xl mx-auto text-center">
          <p className="text-sm text-slate-500">
            No tickets available for this booking.
          </p>
        </div>
      </section>
    );
  }

  const total = booking.totalAmount ?? 0;
  const currency = booking.currency || 'INR';
  const isDemo = !!booking.isDemoPayment;

  return (
    <section className="p-6 sm:p-8 overflow-y-auto">
      <div className="max-w-6xl mx-auto">
        <header className="mb-6">
          <h2 className="text-2xl font-bold tracking-tight text-navy-950">
            My tickets for {booking.event?.title || 'this event'}
          </h2>
          {booking.bookingRef && (
            <p className="mt-1 text-sm text-slate-500">
              Booking reference: {booking.bookingRef}
            </p>
          )}
        </header>

        <section className="grid gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {booking.tickets.map((ticket) => (
            <TicketCard
              key={ticket.ticketCode}
              ticket={ticket}
              booking={booking}
              isDemo={isDemo}
            />
          ))}
        </section>

        {total > 0 && (
          <footer className="mt-6 pt-6 border-t border-slate-200">
            <p className="text-sm text-slate-500">
              Total amount paid: {formatCurrency(total, currency)}
            </p>
          </footer>
        )}
      </div>
    </section>
  );
}

export default TicketsPage;
