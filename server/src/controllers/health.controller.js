import { env } from '../config/env.js';
import { checkDbHealth } from '../config/db.js';
import { catchAsync } from '../utils/catchAsync.js';
import { sendResponse } from '../utils/sendResponse.js';

/**
 * GET /api/health
 * Reports API status, real database availability, environment and server time.
 * Returns 503 when the database is not reachable.
 */
export const getHealth = catchAsync(async (req, res) => {
  const db = await checkDbHealth();

  const data = {
    status: db.isConnected ? 'ok' : 'unavailable',
    db: db.status,
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
    uptime: Number(process.uptime().toFixed(2)),
  };

  if (!db.isConnected) {
    return res.status(503).json({
      success: false,
      message: 'Database is not connected',
      data,
    });
  }

  return sendResponse(res, { statusCode: 200, message: 'Service is healthy', data });
});
