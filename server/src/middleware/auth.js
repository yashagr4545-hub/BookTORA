import { User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { catchAsync } from '../utils/catchAsync.js';
import { verifyAccessToken, getTokenVersion, isTokenIssuedBeforePasswordChange } from '../utils/tokens.js';

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

/**
 * Require a valid Bearer access token and an active account.
 * The user and role are loaded from the database on every request, so a
 * tampered or stale role claim in the JWT never grants permissions.
 */
export const authenticate = catchAsync(async (req, res, next) => {
  const header = req.headers.authorization;

  if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
    throw ApiError.unauthorized('Authentication required');
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    throw ApiError.unauthorized('Authentication required');
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw ApiError.unauthorized('Invalid or expired token');
  }

  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof payload.sub !== 'string' ||
    !OBJECT_ID_PATTERN.test(payload.sub)
  ) {
    throw ApiError.unauthorized('Invalid or expired token');
  }

  const user = await User.findById(payload.sub);
  if (!user) {
    throw ApiError.unauthorized('Invalid or expired token');
  }

  if (!user.isActive) {
    throw ApiError.forbidden('Account is disabled');
  }

  // Authoritative password-change invalidation: every token issued before the
  // latest password change carries an older tokenVersion and is rejected at
  // once, including tokens issued in the same second as the change.
  const tokenVersion = getTokenVersion(payload);
  if (tokenVersion === null || tokenVersion !== (user.tokenVersion ?? 0)) {
    throw ApiError.unauthorized('Invalid or expired token');
  }

  // Defense in depth for tokens older than the change second.
  if (isTokenIssuedBeforePasswordChange(payload, user.passwordChangedAt)) {
    throw ApiError.unauthorized('Invalid or expired token');
  }

  req.user = user;
  req.auth = { payload };
  next();
});

export default authenticate;
