/**
 * response.js — Standardized JSON response helpers.
 *
 * All API responses follow the same shape so the extension UI
 * can handle them consistently.
 *
 * Success:  { success: true,  data: {...},   message: "..." }
 * Error:    { success: false, message: "...", errors: [...] }
 */

/**
 * Send a successful response.
 * @param {Response} res - Express response object
 * @param {*} data - Payload to return
 * @param {string} [message] - Optional human-readable message
 * @param {number} [statusCode=200] - HTTP status code
 */
function sendSuccess(res, data, message = 'OK', statusCode = 200) {
  return res.status(statusCode).json({ success: true, message, data });
}

/**
 * Send an error response. Does NOT expose stack traces.
 * @param {Response} res - Express response object
 * @param {string} message - Safe, user-facing error message
 * @param {number} [statusCode=500] - HTTP status code
 * @param {Array} [errors=[]] - Validation errors array (optional)
 */
function sendError(res, message, statusCode = 500, errors = []) {
  const body = { success: false, message };
  if (errors.length > 0) body.errors = errors;
  return res.status(statusCode).json(body);
}

module.exports = { sendSuccess, sendError };
