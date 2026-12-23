import * as userService from '../services/user.service.js';
import { catchAsync } from '../utils/catchAsync.js';
import { sendResponse } from '../utils/sendResponse.js';
import { clearRefreshCookie } from '../utils/cookies.js';

/**
 * GET /api/users/me
 */
export const getMe = catchAsync(async (req, res) => {
  const user = await userService.getProfile(req.user._id);
  return sendResponse(res, {
    statusCode: 200,
    message: 'Profile fetched',
    data: { user },
  });
});

/**
 * GET /api/users/me/stats
 * Dashboard counts for the signed-in user only.
 */
export const getStats = catchAsync(async (req, res) => {
  const result = await userService.getDashboardStats(req.user._id);
  return sendResponse(res, {
    statusCode: 200,
    message: 'Dashboard stats fetched',
    data: result,
  });
});

/**
 * PATCH /api/users/me
 */
export const updateMe = catchAsync(async (req, res) => {
  const user = await userService.updateProfile(req.user._id, req.body);
  return sendResponse(res, {
    statusCode: 200,
    message: 'Profile updated',
    data: { user },
  });
});

/**
 * PATCH /api/users/me/password
 * Clears the refresh session; the user must sign in again.
 */
export const changePassword = catchAsync(async (req, res) => {
  await userService.changePassword(req.user._id, req.body);
  clearRefreshCookie(res);
  return sendResponse(res, {
    statusCode: 200,
    message: 'Password changed. Please sign in again.',
    data: null,
  });
});
