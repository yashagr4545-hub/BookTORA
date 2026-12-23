import { randomInt, randomUUID } from 'node:crypto';

// Unambiguous alphabets: no I, O, 0 or 1.
const BOOKING_REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TICKET_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomCode(alphabet, length) {
  let code = '';
  for (let index = 0; index < length; index += 1) {
    code += alphabet[randomInt(alphabet.length)];
  }
  return code;
}

/** Booking reference format from DATABASE_SCHEMA.md: BT- followed by 6 chars. */
export function generateBookingRef() {
  return `BT-${randomCode(BOOKING_REF_ALPHABET, 6)}`;
}

/** Unique ticket code, e.g. TKT-7K3M9Q2X. */
export function generateTicketCode() {
  return `TKT-${randomCode(TICKET_CODE_ALPHABET, 8)}`;
}

export { randomUUID };
