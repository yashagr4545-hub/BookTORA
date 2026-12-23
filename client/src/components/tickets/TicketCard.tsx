import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, ExternalLink, ShieldCheck, Ticket as TicketIcon } from 'lucide-react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EventImage } from '@/components/ui/EventImage';
import { formatCurrency } from '@/utils/format';
import type { BookingTicket, BookingTicketList } from '@/types/booking';
import { downloadTicketImage } from '@/utils/ticketDownload';
import { formatEventDate } from '@/utils/format';

interface TicketCardProps {
  ticket: BookingTicket;
  booking: BookingTicketList;
  isDemo?: boolean;
}

export function TicketCard({ ticket, booking, isDemo = false }: TicketCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [downloading, setDownloading] = useState(false);

  const verificationUrl = `${window.location.origin}/tickets/verify/${encodeURIComponent(ticket.ticketCode)}`;

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(verificationUrl, { width: 180, margin: 1, errorCorrectionLevel: 'M' })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url || '');
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [verificationUrl]);

  const event = booking.event;
  const venue = event.venue || {};
  const venueText = [venue.name, venue.addressLine, [venue.city, venue.state].filter(Boolean).join(', '), venue.country]
    .filter(Boolean)
    .join(' · ');
  const tierText = (booking.items || []).map((item) => `${item.name} × ${item.quantity}`).join(', ') || 'General';
  const totalText = formatCurrency(booking.totalAmount ?? 0, booking.currency || 'INR');

  async function handleDownload() {
    setDownloading(true);
    try {
      await downloadTicketImage(ticket, booking, qrDataUrl);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-card">
      {isDemo && (
        <div className="border-b border-amber-200 bg-amber-50 px-5 py-2 text-center text-xs font-bold tracking-wide text-amber-800">
          DEMO PAYMENT — NO MONEY CHARGED
        </div>
      )}

      <p className="text-xs text-slate-500" style={{ marginBottom: 0 }}>Ticket verification reference: {ticket.ticketCode}</p>

      <div className="grid gap-0 md:grid-cols-[260px_1fr]">
        <div className="relative bg-navy-950">
          <EventImage
            src={event.coverImageUrl ?? undefined}
            alt={`${event.title} cover`}
            className="h-full min-h-[220px] w-full object-cover"
          />
        </div>

        <div className="p-6 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold tracking-[0.16em] text-violet-600 uppercase">
                BOOKTORA Ticket
              </p>
              <h3 className="mt-1 text-2xl font-extrabold tracking-tight text-navy-950">
                {event.title}
              </h3>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Confirmed
            </span>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">Attendee</p>
              <p className="mt-1 text-sm font-semibold text-navy-950">{ticket.name || 'Guest'}</p>
              {ticket.email && <p className="text-xs text-slate-500">{ticket.email}</p>}
            </div>
            <div>
              <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">Ticket ID</p>
              <code className="mt-1 inline-block rounded-lg bg-violet-50 px-2.5 py-1 text-sm font-bold tracking-wide text-violet-700">
                {ticket.ticketCode}
              </code>
            </div>
            <div>
              <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">Booking ID</p>
              <p className="mt-1 text-sm font-semibold text-navy-950">{booking.bookingRef}</p>
            </div>
            <div>
              <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">Category / tier</p>
              <p className="mt-1 text-sm font-semibold text-navy-950">{tierText}</p>
            </div>
            <div>
              <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">Number of tickets</p>
              <p className="mt-1 text-sm font-semibold text-navy-950">
                {booking.ticketCount ?? booking.tickets.length}
              </p>
            </div>
            <div>
              <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">Amount paid</p>
              <p className="mt-1 text-sm font-semibold text-navy-950">
                {totalText} {isDemo ? '(demo)' : ''}
              </p>
            </div>
            <div>
              <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">Payment method</p>
              <p className="mt-1 text-sm font-semibold text-navy-950">
                {booking.payment?.paymentMethod || (isDemo ? 'Demo Payment' : '—')}
              </p>
            </div>
            <div>
              <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">Date &amp; time</p>
              <p className="mt-1 text-sm font-semibold text-navy-950">
                {formatEventDate(event.startDate, event.timezone)}
              </p>
            </div>
          </div>

          <div className="mt-4">
            <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">Venue &amp; address</p>
            <p className="mt-1 text-sm text-slate-700">{venueText || 'Venue to be announced'}</p>
          </div>

          <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Verification QR for ${ticket.ticketCode}`}
                  className="h-[108px] w-[108px] rounded-xl border border-slate-200 bg-white p-1"
                />
              ) : (
                <div className="flex h-[108px] w-[108px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-400">
                  <TicketIcon className="h-8 w-8" aria-hidden="true" />
                </div>
              )}
              <p className="max-w-[180px] text-xs leading-relaxed text-slate-500">
                Scan to verify this ticket on BOOKTORA. The code contains a secure verification reference.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={handleDownload} disabled={downloading}>
                <Download className="h-4 w-4" aria-hidden="true" />
                {downloading ? 'Preparing...' : 'Download ticket'}
              </Button>
              <ButtonLink
                size="sm"
                variant="secondary"
                to={`/tickets/verify/${encodeURIComponent(ticket.ticketCode)}`}
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Verify ticket
              </ButtonLink>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

export default TicketCard;
