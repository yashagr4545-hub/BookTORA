/**
 * Send a success response with the standard BOOKTORA envelope:
 * { success: true, message, data, meta? }
 */
export function sendResponse(res, { statusCode = 200, message = 'OK', data = null, meta } = {}) {
  const body = { success: true, message, data };
  if (meta !== undefined) body.meta = meta;
  return res.status(statusCode).json(body);
}

export default sendResponse;
