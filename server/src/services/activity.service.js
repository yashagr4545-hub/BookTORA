import { AdminActivityLog, User } from '../models/index.js';
import { logger } from '../utils/logger.js';
import { buildMeta } from '../utils/pagination.js';

export function serializeActivity(log, admin = null) {
  return {
    _id: String(log._id),
    admin: admin
      ? { _id: String(admin._id), name: admin.name, email: admin.email }
      : null,
    action: log.action,
    targetType: log.targetType,
    targetId: log.targetId,
    metadata: log.metadata ?? {},
    createdAt: log.createdAt,
  };
}

/**
 * Write one admin activity entry. Never throws: logging must not break the
 * admin action that already succeeded.
 */
export async function logAdminActivity({
  adminId,
  action,
  targetType,
  targetId,
  metadata,
}) {
  try {
    const doc = {
      adminId,
      action,
      targetType,
      targetId: String(targetId),
    };
    if (metadata !== undefined && metadata !== null) doc.metadata = metadata;
    return await AdminActivityLog.create(doc);
  } catch (error) {
    logger.warn('Admin activity could not be logged', error);
    return null;
  }
}

async function attachAdmins(logs) {
  const ids = [...new Set(logs.map((log) => String(log.adminId)))];
  if (ids.length === 0) return [];
  const admins = await User.find({ _id: { $in: ids } })
    .select('name email')
    .lean();
  const adminMap = new Map(admins.map((admin) => [String(admin._id), admin]));
  return logs.map((log) => serializeActivity(log, adminMap.get(String(log.adminId)) || null));
}

/** GET /api/admin/activity — newest first, optional action/targetType filter. */
export async function listAdminActivity({ query = {} } = {}) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const filter = {};
  if (query.action) filter.action = query.action;
  if (query.targetType) filter.targetType = query.targetType;

  const [logs, total] = await Promise.all([
    AdminActivityLog.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AdminActivityLog.countDocuments(filter),
  ]);

  return {
    activity: await attachAdmins(logs),
    meta: buildMeta({ page, limit, total }),
  };
}

/** Recent activity entries for the admin dashboard. */
export async function getRecentAdminActivity(limit = 8) {
  const logs = await AdminActivityLog.find().sort({ createdAt: -1 }).limit(limit).lean();
  return attachAdmins(logs);
}
