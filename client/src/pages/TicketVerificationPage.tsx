import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { TicketCard } from '@/components/tickets/TicketCard';
import { paths } from '@/routes/paths';
import { verifyTicket } from '@/services/ticket.service';

export function TicketVerificationPage() {
  const { ticketCode } = useParams<{ ticketCode?: string }>();

  const { data: verified, isLoading, isError } = useQuery({
    queryKey: ['ticket', 'verify', ticketCode],
    queryFn: () => (ticketCode ? verifyTicket(ticketCode) : Promise.reject(new Error('No ticket code'))),
    enabled: !!ticketCode,
    staleTime: 5 * 60 * 1000,
  });

  if (isLoading) {
    return (
      <section className="min-h-screen flex items-center justify-center px-4 text-sm font-medium text-slate-500">
        Loading verification…
      </section>
    );
  }

  if (isError || !verified) {
    return (
      <section className="p-8 text-center">
        <h2 className="text-2xl font-bold text-rose-700 mb-4">Ticket not found</h2>
        <p className="text-slate-600">
          The ticket code <code>{ticketCode}</code> could not be verified.
        </p>
        <Link to="/" className="text-sm text-violet-600 hover:text-violet-700">
          Go home
        </Link>
      </section>
    );
  }

  const ticket = verified;
  const isDemoPayment = !!ticket.isDemoPayment;
  const bookingRef = ticket.bookingRef || ticket.ticketCode || '';
  const event = ticket.event;
  const bookingForCard = {
    bookingRef,
    event: event || { title: '', venue: { name: '', city: '' }, isDemoPayment: isDemoPayment, payment: verified.payment || null, ticketCount: 0, totalAmount: 0, currency: 'INR' },
    tickets: [{ name: ticket.attendeeName, email: null, ticketCode: ticket.ticketCode }],
    totalAmount: verified.payment?.amount || 0,
    currency: verified.payment?.currency || 'INR',
    isDemoPayment: isDemoPayment,
    payment: verified.payment || null,
  };

  return (
    <section className="p-6 sm:p-8 overflow-y-auto max-w-3xl mx-auto">
      <h2 className="text-2xl font-bold tracking-tight text-navy-950 mb-2">
        {isDemoPayment ? 'Demo payment ticket' : 'Ticket'}
      </h2>
      <p className="text-sm text-slate-500 mb-4">
        Ticket code: <code>{ticket.ticketCode}</code>
      </p>

      {event && (
        <div className="mb-6 rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="font-bold text-navy-900 mb-2">
            {event.title}
          </h3>
          <p className="text-slate-600">
            {event.startDate ? new Date(event.startDate).toLocaleDateString() : ''}
            at
            {event.venue?.name || '—'}
          </p>
        </div>
      )}

      <TicketCard
        ticket={ticket as any}
        booking={bookingForCard as any}
        isDemo={isDemoPayment}
      />

      {verified.payment && (
        <div className="mt-4 p-4 rounded-xl bg-navy-950/20 text-sm text-navy-300">
          <p className="mb-1"><strong>Status:</strong> {verified.payment.status}</p>
          <p className="mb-1"><strong>Payment method:</strong> {verified.payment.paymentMethod || '—'}</p>
          {isDemoPayment && (
            <p className="mb-1"><strong>DEMO PAYMENT — NO MONEY CHARGED</strong></p>
          )}
        </div>
      )}

      <div className="mt-6 flex gap-3">
        <Link to="/" className="text-sm text-slate-600">
          Close
        </Link>
        {ticketCode && (
          <Link
            to={paths.ticketVerify(ticketCode)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-slate-600"
          >
            Share ticket
          </Link>
        )}
      </div>
    </section>
  );
}

export default TicketVerificationPage;