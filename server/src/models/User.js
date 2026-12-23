import mongoose from 'mongoose';
import { USER_ROLES, USER_ROLE_VALUES } from '../config/constants.js';
import { EMAIL_REGEX, httpUrlValidator } from '../utils/validators.js';

const { Schema } = mongoose;

const userSchema = new Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [80, 'Name must be at most 80 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: [254, 'Email must be at most 254 characters'],
      match: [EMAIL_REGEX, 'Email is invalid'],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required'],
      select: false,
    },
    role: {
      type: String,
      enum: { values: USER_ROLE_VALUES, message: 'Invalid role: {VALUE}' },
      default: USER_ROLES.USER,
    },
    phone: {
      type: String,
      trim: true,
      match: [/^\+?\d{7,15}$/, 'Phone must contain 7 to 15 digits with an optional +'],
    },
    avatarUrl: {
      type: String,
      trim: true,
      validate: httpUrlValidator('Avatar URL'),
    },
    isEmailVerified: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    refreshTokenHash: { type: String, select: false },
    refreshTokenExpiresAt: { type: Date, select: false },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date, select: false },
    passwordChangedAt: { type: Date },
    // Incremented on every password change. Access JWTs carry this value as `tv`;
    // tokens with a different version are rejected immediately, even in the same second.
    tokenVersion: { type: Number, default: 0, min: 0 },
    lastLoginAt: { type: Date },
  },
  { timestamps: true, collection: 'users' }
);

// email has a unique index from the field definition.
userSchema.index(
  { passwordResetExpiresAt: 1 },
  { partialFilterExpression: { passwordResetExpiresAt: { $type: 'date' } } }
);

export const User = mongoose.models.User || mongoose.model('User', userSchema);

export default User;
