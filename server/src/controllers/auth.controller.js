import * as authService from '../services/auth.service.js';
import { catchAsync } from '../utils/catchAsync.js';
import { sendResponse } from '../utils/sendResponse.js';
import {
  setRefreshCookie,
  clearRefreshCookie,
  getRefreshCookie,
} from '../utils/cookies.js';

/**
 * POST /api/auth/register
 */
export const register = catchAsync(async (req, res) => {
  const result = await authService.register(req.body);
  setRefreshCookie(res, result.refreshToken);

  return sendResponse(res, {
    statusCode: 201,
    message: 'Account created',
    data: { user: result.user, accessToken: result.accessToken },
  });
});

/**
 * POST /api/auth/login
 */
export const login = catchAsync(async (req, res) => {
  const result = await authService.login(req.body);
  setRefreshCookie(res, result.refreshToken);

  return sendResponse(res, {
    statusCode: 200,
    message: 'Logged in',
    data: { user: result.user, accessToken: result.accessToken },
  });
});

/**
 * POST /api/auth/refresh
 * Rotates the refresh cookie and returns a new access token.
 */
export const refresh = catchAsync(async (req, res) => {
  try {
    const result = await authService.refresh(getRefreshCookie(req));
    setRefreshCookie(res, result.refreshToken);

    return sendResponse(res, {
      statusCode: 200,
      message: 'Token refreshed',
      data: { user: result.user, accessToken: result.accessToken },
    });
  } catch (error) {
    // A rejected refresh cookie is useless; remove it from the client.
    clearRefreshCookie(res);
    throw error;
  }
});

/**
 * POST /api/auth/logout
 */
export const logout = catchAsync(async (req, res) => {
  const header = req.headers.authorization;
  const accessToken =
    typeof header === 'string' && header.startsWith('Bearer ')
      ? header.slice('Bearer '.length).trim()
      : null;

  await authService.logout({
    rawRefreshToken: getRefreshCookie(req),
    accessToken,
  });

  clearRefreshCookie(res);
  return sendResponse(res, { statusCode: 200, message: 'Logged out', data: null });
});

/**
 * GET /api/auth/me
 */
export const me = catchAsync(async (req, res) => {
  const user = await authService.getCurrentUser(req.user);
  return sendResponse(res, {
    statusCode: 200,
    message: 'Current user fetched',
    data: { user },
  });
});
