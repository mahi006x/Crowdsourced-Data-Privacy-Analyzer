/**
 * errorHandler.js — Centralized Express error handler.
 *
 * This middleware catches all errors thrown with next(err) anywhere in the app.
 * It returns a consistent JSON response and NEVER exposes stack traces
 * in production (which would reveal internal implementation details).
 *
 * Usage in app.js: app.use(errorHandler) — must be the LAST middleware.
 */

const logger = require('../utils/logger');
const { isProduction } = require('../config/env');

function errorHandler(err, req, res, next) {
  // Log the full error internally — this goes to server logs, not to the client
  logger.error('Unhandled error', {
    message: err.message,
    path: req.path,
    method: req.method,
    // Stack is only logged in development to avoid noise in production logs
    ...(isProduction ? {} : { stack: err.stack }),
  });

  // MongoDB duplicate key error (e.g. duplicate email or duplicate review)
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return res.status(409).json({
      success: false,
      message: `A record with that ${field} already exists.`,
    });
  }

  // Mongoose validation errors (schema-level)
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({
      success: false,
      message: 'Validation failed.',
      errors: messages,
    });
  }

  // Mongoose CastError (e.g. invalid ObjectId in URL param)
  if (err.name === 'CastError') {
    return res.status(400).json({
      success: false,
      message: 'Invalid ID format.',
    });
  }

  // Use the status code set on the error if available, else default to 500
  const statusCode = err.statusCode || err.status || 500;

  // In production, show a generic message for 5xx errors
  const message =
    statusCode >= 500 && isProduction
      ? 'An unexpected error occurred. Please try again later.'
      : err.message || 'An unexpected error occurred.';

  return res.status(statusCode).json({ success: false, message });
}

module.exports = errorHandler;
