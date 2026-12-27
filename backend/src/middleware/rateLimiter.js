/**
 * rateLimiter.js — Rate limiting middleware using express-rate-limit.
 *
 * Why rate limiting?
 *   Without it, a single user can spam the login endpoint to brute-force
 *   passwords, flood the review endpoint with fake reviews, or cause a DoS
 *   by making thousands of API requests per second.
 *
 * Three limiters are exported:
 *   generalLimiter  — Applied to all routes (generous, prevents obvious abuse)
 *   authLimiter     — Strict limit on login/register (prevents brute-force)
 *   reviewLimiter   — Moderate limit on review/report submission
 */

const rateLimit = require('express-rate-limit');

/**
 * Helper to create a rate limiter with consistent error format.
 */
function createLimiter(windowMs, max, message) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,  // Return rate limit info in RateLimit-* headers
    legacyHeaders: false,    // Disable deprecated X-RateLimit-* headers
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        message,
      });
    },
  });
}

// Allow 100 requests per 15 minutes from a single IP
const generalLimiter = createLimiter(
  15 * 60 * 1000, // 15 minutes
  100,
  'Too many requests from this IP. Please wait and try again.'
);

// 10 login/register attempts per 15 minutes — prevents brute-force attacks
const authLimiter = createLimiter(
  15 * 60 * 1000,
  10,
  'Too many authentication attempts. Please wait 15 minutes before trying again.'
);

// 5 reviews/reports per 10 minutes — prevents review bombing
const reviewLimiter = createLimiter(
  10 * 60 * 1000,
  5,
  'You are submitting reviews or reports too quickly. Please wait before trying again.'
);

// 30 analysis submissions per 10 minutes per IP
const analyzeLimiter = createLimiter(
  10 * 60 * 1000,
  30,
  'Too many analysis submissions from this IP. Please wait and try again.'
);

// 60 batch website lookups per 10 minutes per IP
const lookupLimiter = createLimiter(
  10 * 60 * 1000,
  60,
  'Too many website lookups from this IP. Please wait and try again.'
);

module.exports = { generalLimiter, authLimiter, reviewLimiter, analyzeLimiter, lookupLimiter };
