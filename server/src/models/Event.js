import mongoose from 'mongoose';
import { env } from '../config/env.js';
import {
  EVENT_CATEGORIES,
  EVENT_CATEGORY_VALUES,
  EVENT_STATUSES,
  EVENT_STATUS_VALUES,
} from '../config/constants.js';
import { httpUrlValidator, integerValidator, isHttpUrl } from '../utils/validators.js';

const { Schema } = mongoose;

const venueSchema = new Schema(
  {
    name: { type: String, required: [true, 'Venue name is required'], trim: true },
    addressLine: { type: String, trim: true },
    city: { type: String, required: [true, 'Venue city is required'], trim: true },
    state: { type: String, trim: true },
    country: { type: String, trim: true },
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
  },
  { _id: false }
);

const ticketTypeSchema = new Schema({
  name: {
    type: String,
    required: [true, 'Ticket tier name is required'],
    trim: true,
    minlength: [2, 'Ticket tier name must be at least 2 characters'],
    maxlength: [50, 'Ticket tier name must be at most 50 characters'],
  },
  description: {
    type: String,
    trim: true,
    maxlength: [300, 'Ticket tier description must be at most 300 characters'],
  },
  price: {
    type: Number,
    required: [true, 'Ticket price is required'],
    min: [0, 'Ticket price cannot be negative'],
    max: [10_000_000, 'Ticket price is too large'],
    validate: integerValidator('price'),
  },
  currency: {
    type: String,
    default: () => env.DEFAULT_CURRENCY,
    uppercase: true,
    trim: true,
    match: [/^[A-Z]{3}$/, 'Currency must be a 3-letter code'],
  },
  quantityTotal: {
    type: Number,
    required: [true, 'quantityTotal is required'],
    min: [1, 'quantityTotal must be at least 1'],
    max: [100_000, 'quantityTotal must be at most 100000'],
    validate: integerValidator('quantityTotal'),
  },
  quantitySold: {
    type: Number,
    default: 0,
    min: [0, 'quantitySold cannot be negative'],
    validate: [
      integerValidator('quantitySold'),
      {
        validator(value) {
          return value == null || this.quantityTotal == null || value <= this.quantityTotal;
        },
        message: 'quantitySold cannot exceed quantityTotal',
      },
    ],
  },
  maxPerBooking: {
    type: Number,
    default: 6,
    min: [1, 'maxPerBooking must be at least 1'],
    max: [10, 'maxPerBooking must be at most 10'],
    validate: integerValidator('maxPerBooking'),
  },
  salesStartAt: { type: Date, required: [true, 'salesStartAt is required'] },
  salesEndAt: {
    type: Date,
    required: [true, 'salesEndAt is required'],
    validate: {
      validator(value) {
        return !value || !this.salesStartAt || value >= this.salesStartAt;
      },
      message: 'salesEndAt must be on or after salesStartAt',
    },
  },
  isActive: { type: Boolean, default: true },
});

const eventSchema = new Schema(
  {
    organizerId: {
      type: Schema.Types.ObjectId,
      ref: 'Organizer',
      required: [true, 'organizerId is required'],
      immutable: true,
    },
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      minlength: [3, 'Title must be at least 3 characters'],
      maxlength: [120, 'Title must be at most 120 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Slug is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      minlength: [20, 'Description must be at least 20 characters'],
      maxlength: [10_000, 'Description must be at most 10000 characters'],
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: { values: EVENT_CATEGORY_VALUES, message: 'Invalid category: {VALUE}' },
    },
    tags: {
      type: [
        {
          type: String,
          trim: true,
          lowercase: true,
          minlength: [2, 'Each tag must be at least 2 characters'],
          maxlength: [24, 'Each tag must be at most 24 characters'],
        },
      ],
      validate: {
        validator: (tags) => !tags || tags.length <= 10,
        message: 'An event can have at most 10 tags',
      },
    },
    coverImageUrl: {
      type: String,
      required: [true, 'Cover image URL is required'],
      trim: true,
      validate: httpUrlValidator('Cover image URL'),
    },
    galleryImageUrls: {
      type: [String],
      validate: [
        {
          validator: (urls) => !urls || urls.length <= 6,
          message: 'An event can have at most 6 gallery images',
        },
        {
          validator: (urls) => !urls || urls.every(isHttpUrl),
          message: 'Gallery image URLs must be valid http(s) URLs',
        },
      ],
    },
    venue: {
      type: venueSchema,
      required: [true, 'Venue is required'],
    },
    isOnline: { type: Boolean, default: false },
    onlineUrl: {
      type: String,
      trim: true,
      validate: httpUrlValidator('Online URL'),
    },
    startDate: { type: Date, required: [true, 'startDate is required'] },
    endDate: {
      type: Date,
      required: [true, 'endDate is required'],
      validate: {
        validator(value) {
          return !value || !this.startDate || value > this.startDate;
        },
        message: 'endDate must be after startDate',
      },
    },
    timezone: { type: String, required: true, trim: true, default: 'Asia/Kolkata' },
    ticketTypes: { type: [ticketTypeSchema], default: [] },
    status: {
      type: String,
      enum: { values: EVENT_STATUS_VALUES, message: 'Invalid event status: {VALUE}' },
      default: EVENT_STATUSES.DRAFT,
    },
    rejectionReason: { type: String, trim: true },
    publishedAt: { type: Date },
    cancelledAt: { type: Date },
    cancellationReason: { type: String, trim: true },
    isFeatured: { type: Boolean, default: false },
    ratingAverage: { type: Number, default: 0, min: 0, max: 5 },
    ratingCount: { type: Number, default: 0, min: 0 },
    totalSold: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, collection: 'events' }
);

/**
 * Cross-field rules that need the whole event document:
 * - online events need an online URL
 * - tier names are unique within the event
 * - all tiers use one currency
 * - ticket sales end on or before the event starts
 * - at least one tier exists before the event leaves DRAFT
 */
eventSchema.pre('validate', function validateEvent() {
  if (this.isOnline && !this.onlineUrl) {
    this.invalidate('onlineUrl', 'onlineUrl is required for online events');
  }

  const tiers = Array.isArray(this.ticketTypes) ? this.ticketTypes : [];
  const names = new Set();
  const currencies = new Set();

  tiers.forEach((tier, index) => {
    const normalizedName = typeof tier.name === 'string' ? tier.name.trim().toLowerCase() : '';
    if (normalizedName) {
      if (names.has(normalizedName)) {
        this.invalidate(
          `ticketTypes.${index}.name`,
          'Ticket tier names must be unique within the event'
        );
      }
      names.add(normalizedName);
    }

    if (tier.currency) currencies.add(String(tier.currency).toUpperCase());

    if (this.startDate && tier.salesEndAt && tier.salesEndAt > this.startDate) {
      this.invalidate(
        `ticketTypes.${index}.salesEndAt`,
        'Ticket sales must end on or before the event start date'
      );
    }
  });

  if (currencies.size > 1) {
    tiers.forEach((tier, index) => {
      if (String(tier.currency).toUpperCase() !== String(tiers[0].currency).toUpperCase()) {
        this.invalidate(`ticketTypes.${index}.currency`, 'All ticket tiers must use the same currency');
      }
    });
  }

  if (this.status !== EVENT_STATUSES.DRAFT && tiers.length === 0) {
    this.invalidate('ticketTypes', 'At least one ticket tier is required before submitting for review');
  }
});

// slug has a unique index from the field definition.
eventSchema.index({ status: 1, startDate: 1 });
eventSchema.index({ organizerId: 1, status: 1, createdAt: -1 });
eventSchema.index({ category: 1, status: 1, startDate: 1 });
eventSchema.index({ 'venue.city': 1, status: 1, startDate: 1 });
eventSchema.index({ title: 'text', description: 'text', tags: 'text' });
eventSchema.index({ isFeatured: 1, status: 1, startDate: 1 });

export const Event = mongoose.models.Event || mongoose.model('Event', eventSchema);

export default Event;
