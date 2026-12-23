import mongoose from 'mongoose';
import {
  ADMIN_ACTIVITY_ACTION_VALUES,
  ADMIN_ACTIVITY_TARGET_TYPE_VALUES,
} from '../config/constants.js';

const { Schema } = mongoose;

/**
 * Append-only log of administrative actions. Stores the acting admin, the
 * action, the target resource and non-sensitive metadata only. Never store
 * passwords, tokens, payment secrets or card details here.
 */
const adminActivityLogSchema = new Schema(
  {
    adminId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    action: {
      type: String,
      required: [true, 'Action is required'],
      enum: {
        values: ADMIN_ACTIVITY_ACTION_VALUES,
        message: 'Invalid admin activity action: {VALUE}',
      },
    },
    targetType: {
      type: String,
      required: [true, 'Target type is required'],
      enum: {
        values: ADMIN_ACTIVITY_TARGET_TYPE_VALUES,
        message: 'Invalid admin activity target type: {VALUE}',
      },
    },
    targetId: { type: String, required: [true, 'Target id is required'], trim: true },
    metadata: { type: Schema.Types.Mixed },
  },
  { timestamps: true, collection: 'adminactivitylogs' }
);

adminActivityLogSchema.index({ createdAt: -1 });
adminActivityLogSchema.index({ adminId: 1, createdAt: -1 });
adminActivityLogSchema.index({ targetType: 1, targetId: 1 });

export const AdminActivityLog =
  mongoose.models.AdminActivityLog || mongoose.model('AdminActivityLog', adminActivityLogSchema);

export default AdminActivityLog;
