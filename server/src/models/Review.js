import mongoose from 'mongoose';
import { REVIEW_STATUSES, REVIEW_STATUS_VALUES } from '../config/constants.js';
import { integerValidator } from '../utils/validators.js';

const { Schema } = mongoose;

const organizerReplySchema = new Schema(
  {
    text: {
      type: String,
      required: [true, 'Reply text is required'],
      trim: true,
      minlength: [5, 'Reply must be at least 5 characters'],
      maxlength: [1000, 'Reply must be at most 1000 characters'],
    },
    repliedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const reviewSchema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    organizerId: { type: Schema.Types.ObjectId, ref: 'Organizer', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
      unique: true,
    },
    rating: {
      type: Number,
      required: [true, 'Rating is required'],
      min: [1, 'Rating must be at least 1'],
      max: [5, 'Rating must be at most 5'],
      validate: integerValidator('rating'),
    },
    title: {
      type: String,
      trim: true,
      minlength: [3, 'Title must be at least 3 characters'],
      maxlength: [100, 'Title must be at most 100 characters'],
    },
    comment: {
      type: String,
      required: [true, 'Comment is required'],
      trim: true,
      minlength: [5, 'Comment must be at least 5 characters'],
      maxlength: [2000, 'Comment must be at most 2000 characters'],
    },
    status: {
      type: String,
      enum: { values: REVIEW_STATUS_VALUES, message: 'Invalid review status: {VALUE}' },
      default: REVIEW_STATUSES.PUBLISHED,
    },
    organizerReply: { type: organizerReplySchema },
    isEdited: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'reviews' }
);

// bookingId has a unique index from the field definition.
reviewSchema.index({ eventId: 1, status: 1, createdAt: -1 });
reviewSchema.index({ userId: 1, createdAt: -1 });
reviewSchema.index({ organizerId: 1, status: 1 });

export const Review = mongoose.models.Review || mongoose.model('Review', reviewSchema);

export default Review;
