/**
 * authController.js — Handles user registration, login, and profile retrieval.
 *
 * Security notes:
 *   - Passwords are hashed with bcrypt (12 salt rounds) before storage
 *   - JWT payload contains only non-sensitive fields (userId, email, role)
 *   - On login failure, we return the SAME error message for both
 *     "email not found" and "wrong password" to prevent user enumeration
 *   - Password hashes are never returned in any response
 */

const jwt = require('jsonwebtoken');
const { validationResult } = require('express-validator');
const User = require('../models/User');
const { jwt: jwtConfig } = require('../config/env');
const { sendSuccess, sendError } = require('../utils/response');
const logger = require('../utils/logger');

/**
 * POST /api/auth/register
 * Create a new user account.
 */
async function register(req, res, next) {
  try {
    // Check for validation errors from express-validator middleware
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return sendError(res, 'Validation failed.', 400, errors.array().map(e => e.msg));
    }

    const { name, email, password } = req.body;

    // Check if email is already registered
    const existing = await User.findOne({ email });
    if (existing) {
      return sendError(res, 'An account with this email already exists.', 409);
    }

    // Hash password and create user
    const passwordHash = await User.hashPassword(password);
    const user = await User.create({ name, email, passwordHash });

    // Generate JWT
    const token = jwt.sign(
      { userId: user._id, email: user.email, role: user.role },
      jwtConfig.secret,
      { expiresIn: jwtConfig.expiresIn }
    );

    logger.info('New user registered', { userId: user._id, email: user.email });

    return sendSuccess(
      res,
      { token, user },
      'Account created successfully.',
      201
    );
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/login
 * Authenticate with email and password; returns a JWT.
 */
async function login(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return sendError(res, 'Validation failed.', 400, errors.array().map(e => e.msg));
    }

    const { email, password } = req.body;

    // Fetch user including password hash (normally excluded by select: false)
    const user = await User.findOne({ email }).select('+passwordHash');

    // Use the same error message for "not found" and "wrong password"
    // to prevent user enumeration attacks
    const genericError = 'Invalid email or password.';

    if (!user) {
      return sendError(res, genericError, 401);
    }

    const isValid = await user.comparePassword(password);
    if (!isValid) {
      logger.warn('Failed login attempt', { email, ip: req.ip });
      return sendError(res, genericError, 401);
    }

    const token = jwt.sign(
      { userId: user._id, email: user.email, role: user.role },
      jwtConfig.secret,
      { expiresIn: jwtConfig.expiresIn }
    );

    logger.info('User logged in', { userId: user._id, email: user.email });

    // Return token and safe user object (passwordHash stripped by toJSON transform)
    return sendSuccess(res, { token, user }, 'Logged in successfully.');
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/auth/me
 * Return the authenticated user's profile.
 * Requires: authenticateUser middleware
 */
async function getMe(req, res, next) {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) {
      return sendError(res, 'User not found.', 404);
    }
    return sendSuccess(res, { user });
  } catch (err) {
    next(err);
  }
}

module.exports = { register, login, getMe };
