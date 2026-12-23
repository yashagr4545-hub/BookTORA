import { Organizer } from '../models/index.js';
import { USER_ROLES, ORGANIZER_STATUSES } from '../config/constants.js';
import { ApiError } from '../utils/ApiError.js';
import { catchAsync } from '../utils/catchAsync.js';

/**
 * Allow only the listed roles. Must run after authenticate().
 * Roles come from the database user record (req.user), never from the request.
 */
export function authorize(...roles) {
  const allowed = roles.flat();

  return function authorizeRoles(req, res, next) {
    if (!req.user) {
      return next(ApiError.unauthorized('Authentication required'));
    }
    if (!allowed.includes(req.user.role)) {
      return next(ApiError.forbidden('You are not allowed to do this'));
    }
    return next();
  };
}

/**
 * Organizer permission = role ORGANIZER (assigned on approval) plus an
 * APPROVED organizer profile. Suspended, rejected or missing profiles are
 * blocked even when the token or role claims are valid.
 * Use { allowAdmin: true } on routes where the approved permission matrix
 * also allows admins.
 */
export function requireApprovedOrganizer({ allowAdmin = false } = {}) {
  return catchAsync(async (req, res, next) => {
    if (!req.user) {
      throw ApiError.unauthorized('Authentication required');
    }

    if (req.user.role === USER_ROLES.ADMIN) {
      if (allowAdmin) return next();
      throw ApiError.forbidden('Organizer access required');
    }

    if (req.user.role !== USER_ROLES.ORGANIZER) {
      throw ApiError.forbidden('Organizer access required');
    }

    const organizer = await Organizer.findOne({ userId: req.user._id });
    if (!organizer || organizer.status !== ORGANIZER_STATUSES.APPROVED) {
      throw ApiError.forbidden('Organizer account is not approved');
    }

    req.organizer = organizer;
    return next();
  });
}
