import type { BookingTicket, BookingTicketList } from '@/types/booking';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number): number {
  const words = text.split(' ');
  let line = '';
  let cursor = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cursor);
      cursor += lineHeight;
      line = word;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, cursor);
    cursor += lineHeight;
  }
  return cursor;
}

export async function downloadTicketImage(
  ticket: BookingTicket,
  booking: BookingTicketList,
  qrDataUrl: string | null
): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1640;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header band
  ctx.fillStyle = '#4f46e5';
  ctx.fillRect(0, 0, canvas.width, 150);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px Arial, sans-serif';
  ctx.fillText('BOOKTORA', 48, 78);
  ctx.font = '20px Arial, sans-serif';
  ctx.fillText('Event ticket', 48, 118);

  if (booking.isDemoPayment) {
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(canvas.width - 360, 44, 320, 52);
    ctx.fillStyle = '#78350f';
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DEMO PAYMENT - NO MONEY CHARGED', canvas.width - 200, 78);
    ctx.textAlign = 'left';
  }

  const cover = await loadImage(booking.event.coverImageUrl || '');
  if (cover) {
    ctx.drawImage(cover, 48, 180, canvas.width - 96, 360);
  } else {
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(48, 180, canvas.width - 96, 360);
  }

  let y = 580;
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 40px Arial, sans-serif';
  y = wrapText(ctx, booking.event.title, 48, y, canvas.width - 96, 50);

  ctx.font = '24px Arial, sans-serif';
  ctx.fillStyle = '#475569';
  const dateText = booking.event.startDate
    ? new Date(booking.event.startDate).toLocaleString('en-IN', {
        dateStyle: 'full',
        timeStyle: 'short',
      })
    : '';
  ctx.fillText(dateText, 48, y + 8);
  y += 52;

  const venue = booking.event.venue;
  const venueLines = [venue?.name, venue?.addressLine, [venue?.city, venue?.state].filter(Boolean).join(', '), venue?.country]
    .filter(Boolean)
    .join(' · ');
  ctx.fillText(venueLines, 48, y + 8);
  y += 52;

  const rows: [string, string][] = [
    ['Attendee', ticket.name || 'Guest'],
    ['Ticket ID', ticket.ticketCode],
    ['Booking ID', booking.bookingRef],
    ['Ticket category', booking.items?.map((item) => `${item.name} x${item.quantity}`).join(', ') || 'General'],
    ['Number of tickets', String(booking.ticketCount ?? booking.tickets.length)],
    ['Amount paid', `${((booking.totalAmount ?? 0) / 100).toFixed(2)} ${booking.currency || 'INR'} (demo)`],
    ['Payment method', booking.payment?.paymentMethod || 'Demo Payment'],
    ['Status', 'Confirmed'],
  ];

  y += 20;
  for (const [label, value] of rows) {
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.fillStyle = '#64748b';
    ctx.fillText(label.toUpperCase(), 48, y);
    ctx.font = '26px Arial, sans-serif';
    ctx.fillStyle = '#0f172a';
    wrapText(ctx, value, 48, y + 30, canvas.width - 96, 34);
    y += 84;
  }

  if (qrDataUrl) {
    const qr = await loadImage(qrDataUrl);
    if (qr) {
      ctx.drawImage(qr, canvas.width - 320, y - 40, 272, 272);
      ctx.font = '16px Arial, sans-serif';
      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'center';
      ctx.fillText('Scan to verify', canvas.width - 184, y + 252);
      ctx.textAlign = 'left';
    }
  }

  const footerY = canvas.height - 90;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, footerY - 40, canvas.width, 130);
  ctx.font = '18px Arial, sans-serif';
  ctx.fillStyle = '#475569';
  ctx.textAlign = 'center';
  ctx.fillText('Show this ticket at the venue. Ticket details are verified by BOOKTORA.', canvas.width / 2, footerY);
  ctx.fillText('DEMO PAYMENT - NO MONEY CHARGED', canvas.width / 2, footerY + 30);
  ctx.textAlign = 'left';

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `BOOKTORA-ticket-${ticket.ticketCode}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 'image/png');
}
