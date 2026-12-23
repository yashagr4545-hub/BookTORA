import mongoose from 'mongoose';
import {
  ORGANIZER_STATUSES,
  ORGANIZER_STATUS_VALUES,
} from '../config/constants.js';
import { EMAIL_REGEX, httpUrlValidator } from '../utils/validators.js';

const { Schema } = mongoose;

const organizerSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'userId is required'],
      unique: true,
    },
    organizationName: {
      type: String,
      required: [true, 'Organization name is required'],
      trim: true,
      minlength: [2, 'Organization name must be at least 2 characters'],
      maxlength: [100, 'Organization name must be at most 100 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Slug is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must contain lowercase letters, numbers and hyphens'],
    },
    bio: {
      type: String,
      trim: true,
      maxlength: [1000, 'Bio must be at most 1000 characters'],
    },
    logoUrl: {
      type: String,
      trim: true,
      validate: httpUrlValidator('Logo URL'),
    },
    website: {
      type: String,
      trim: true,
      validate: httpUrlValidator('Website'),
    },
    contactEmail: {
      type: String,
      required: [true, 'Contact email is required'],
      trim: true,
      lowercase: true,
      maxlength: [254, 'Contact email must be at most 254 characters'],
      match: [EMAIL_REGEX, 'Contact email is invalid'],
    },
    contactPhone: {
      type: String,
      required: [true, 'Contact phone is required'],
      trim: true,
    },
    status: {
      type: String,
      enum: { values: ORGANIZER_STATUS_VALUES, message: 'Invalid organizer status: {VALUE}' },
      default: ORGANIZER_STATUSES.PENDING,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: [500, 'Rejection reason must be at most 500 characters'],
    },
    commissionRate: { type: Number, min: 0, max: 100, default: 0 },
    stripeAccountId: { type: String, select: false },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
  },
  { timestamps: true, collection: 'organizers' }
);

// userId and slug have unique indexes from the field definitions.
organizerSchema.index({ status: 1 });

export const Organizer = mongoose.models.Organizer || mongoose.model('Organizer', organizerSchema);

export default Organizer;
