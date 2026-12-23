import mongoose from 'mongoose';
import { Event } from '../models/index.js';
import { EVENT_STATUSES } from '../config/constants.js';

/**
 * Atomic ticket inventory operations.
 *
 * Stock lives in Event.ticketTypes[].quantitySold. Reservation and release are
 * single-document conditional updates, so they are safe on standalone MongoDB
 * (no multi-document transactions assumed).
 */

export function toObjectId(value) {
  if (value instanceof mongoose.Types.ObjectId) return value;
  if (!mongoose.isValidObjectId(value)) return null;
  return new mongoose.Types.ObjectId(String(value));
}

/**
 * Atomically reserve `quantity` tickets of one tier.
 * Returns true only when the event is published, not started, the tier is
 * active, inside its sales window and has enough remaining stock.
 */
export async function reserveTier({ eventId, ticketTypeId, quantity, now = new Date() }) {
  const tierObjectId = toObjectId(ticketTypeId);
  if (!tierObjectId) return false;

  const updated = await Event.findOneAndUpdate(
    {
      _id: eventId,
      status: EVENT_STATUSES.PUBLISHED,
      startDate: { $gt: now },
      $expr: {
        $gt: [
          {
            $size: {
              $filter: {
                input: '$ticketTypes',
                as: 'tier',
                cond: {
                  $and: [
                    { $eq: ['$$tier._id', tierObjectId] },
                    { $eq: ['$$tier.isActive', true] },
                    { $lte: ['$$tier.salesStartAt', now] },
                    { $gte: ['$$tier.salesEndAt', now] },
                    {
                      $lte: [
                        { $add: ['$$tier.quantitySold', quantity] },
                        '$$tier.quantityTotal',
                      ],
                    },
                  ],
                },
              },
            },
          },
          0,
        ],
      },
    },
    { $inc: { 'ticketTypes.$[tier].quantitySold': quantity, totalSold: quantity } },
    { arrayFilters: [{ 'tier._id': tierObjectId }], returnDocument: 'after' }
  );

  return Boolean(updated);
}

/**
 * Release previously reserved tickets. Guarded so quantitySold never drops
 * below zero; the booking status transition is the "release exactly once" guard.
 */
export async function releaseTier({ eventId, ticketTypeId, quantity }) {
  const tierObjectId = toObjectId(ticketTypeId);
  if (!tierObjectId || quantity <= 0) return;

  await Event.updateOne(
    {
      _id: eventId,
      ticketTypes: { $elemMatch: { _id: tierObjectId, quantitySold: { $gte: quantity } } },
    },
    { $inc: { 'ticketTypes.$[tier].quantitySold': -quantity, totalSold: -quantity } },
    { arrayFilters: [{ 'tier._id': tierObjectId }] }
  );
}

export async function releaseItems(eventId, items = []) {
  for (const item of items) {
    await releaseTier({
      eventId,
      ticketTypeId: item.ticketTypeId,
      quantity: item.quantity,
    });
  }
}
