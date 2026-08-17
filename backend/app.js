/**
 * app.js — Express application factory.
 *
 * Separating the app definition from server.js allows the app to be
 * imported cleanly in tests without starting a real HTTP server.
 *
 * Security middleware applied (in order):
 *   1. Helmet          — Sets secure HTTP response headers
 *   2. CORS            — Restricts cross-origin access
 *   3. Rate limiter    — Prevents excessive requests
 *   4. Body parser     — With a 10 KB size limit
 *   5. Morgan          — HTTP request logging (dev only)
 *   6. Routes          — Application routes
 *   7. 404 handler     — Catches unmatched routes
 *   8. Error handler   — Centralized error formatting
 */

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');

const { clientOrigin, nodeEnv } = require('./src/config/env');
const { generalLimiter } = require('./src/middleware/rateLimiter');
const errorHandler = require('./src/middleware/errorHandler');
const { sendError } = require('./src/utils/response');

// Routes
const authRoutes = require('./src/routes/auth');
const websiteRoutes = require('./src/routes/websites');
const adminRoutes = require('./src/routes/admin');

const app = express();

// ── 1. Helmet: Security headers ─────────────────────────────────────────────
// Sets headers like X-Content-Type-Options, X-Frame-Options, etc.
// Cross-origin policies are relaxed slightly to allow extension fetches.
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

// ── 2. CORS ──────────────────────────────────────────────────────────────────
// Chrome extension pages have a chrome-extension:// origin.
// We allow all origins here because the extension ID varies per installation.
// Sensitive endpoints are protected by JWT, not by CORS alone.
app.use(cors({
  origin: clientOrigin === '*' ? true : clientOrigin,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// ── 3. Global rate limiter ───────────────────────────────────────────────────
app.use(generalLimiter);

// ── 4. Body parser (10 KB limit prevents large payload attacks) ──────────────
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: false, limit: '10kb' }));

// ── 5. HTTP request logging (development only) ───────────────────────────────
if (nodeEnv !== 'production') {
  app.use(morgan('dev'));
}

// ── 6. Routes ────────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api', websiteRoutes);        // /api/websites/:domain, /api/analyze, /api/reviews/:id
app.use('/api/admin', adminRoutes);

// Health check — useful for confirming the server is running
app.get('/api/health', (req, res) => {
  res.json({ success: true, message: 'Server is running.', timestamp: new Date().toISOString() });
});

// ── 7. 404 handler ───────────────────────────────────────────────────────────
app.use((req, res) => {
  sendError(res, `Route not found: ${req.method} ${req.path}`, 404);
});

// ── 8. Centralized error handler (must be last) ───────────────────────────────
app.use(errorHandler);

module.exports = app;
