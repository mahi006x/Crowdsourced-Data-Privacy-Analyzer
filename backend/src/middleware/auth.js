/**
 * auth.js — Authentication and authorization middleware.
 *
 * authenticateUser: Validates the JWT in the Authorization header.
 *   Attaches req.user = { userId, email, role } on success.
 *   Returns 401 if the token is missing, expired, or invalid.
 *
 * requireRole(...roles): Ensures the authenticated user has one of the
 *   specified roles. Returns 403 if the role check fails.
 *
 * Usage:
 *   router.get('/admin/stats', authenticateUser, requireRole('ADMIN'), handler)
 *   router.post('/reviews',    authenticateUser, handler)
 */

const jwt = require('jsonwebtoken');
const { jwt: jwtConfig } = require('../config/env');
const { sendError } = require('../utils/response');
const logger = require('../utils/logger');

/**
 * Extracts and verifies the Bearer JWT from the Authorization header.
 * On success, sets req.user and calls next().
 */
function authenticateUser(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return sendError(res, 'Authentication required. Please log in.', 401);
  }

  const token = authHeader.slice(7); // Remove "Bearer " prefix

  try {
    const payload = jwt.verify(token, jwtConfig.secret);
    // Only attach safe, non-sensitive fields to req.user
    req.user = {
      userId: payload.userId,
      email: payload.email,
      role: payload.role,
    };
    next();
  } catch (err) {
    // Log the failure but return a generic message to the client
    logger.warn('JWT verification failed', { error: err.message, ip: req.ip });

    if (err.name === 'TokenExpiredError') {
      return sendError(res, 'Session expired. Please log in again.', 401);
    }
    return sendError(res, 'Invalid authentication token.', 401);
  }
}

/**
 * Role-based access control middleware.
 * Must be used AFTER authenticateUser.
 *
 * @param {...string} roles - Allowed roles (e.g. 'ADMIN', 'MODERATOR')
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      // Should not happen if authenticateUser runs first, but guard anyway
      return sendError(res, 'Authentication required.', 401);
    }

    if (!roles.includes(req.user.role)) {
      logger.warn('Unauthorized role access attempt', {
        userId: req.user.userId,
        userRole: req.user.role,
        requiredRoles: roles,
        path: req.path,
      });
      return sendError(res, 'You do not have permission to perform this action.', 403);
    }

    next();
  };
}

module.exports = { authenticateUser, requireRole };
