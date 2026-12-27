const express = require('express');
const router = express.Router();

const { submitAnalysis, lookupWebsites, getWebsite, getWebsiteReviews, getWebsiteReportSummary } = require('../controllers/websiteController');
const { submitReview, updateReview, deleteReview, markHelpful } = require('../controllers/reviewController');
const { submitReport } = require('../controllers/reportController');
const { authenticateUser } = require('../middleware/auth');
const { reviewLimiter, analyzeLimiter, lookupLimiter } = require('../middleware/rateLimiter');
const { analyzeRules } = require('../validators/analyze');
const { lookupRules } = require('../validators/lookup');
const { submitReviewRules, updateReviewRules } = require('../validators/review');
const { submitReportRules } = require('../validators/report');

// ─── Analysis Submission (no auth required — content script sends this) ───────
// POST /api/analyze
router.post('/analyze', analyzeLimiter, analyzeRules, submitAnalysis);

// ─── Batch Website Lookup (public, for link badges) ───────────────────────────
// POST /api/websites/lookup
router.post('/websites/lookup', lookupLimiter, lookupRules, lookupWebsites);

// ─── Website Info (public) ────────────────────────────────────────────────────
// GET /api/websites/:domain
router.get('/websites/:domain', getWebsite);

// GET /api/websites/:domain/reviews
router.get('/websites/:domain/reviews', getWebsiteReviews);

// GET /api/websites/:domain/reports/summary
router.get('/websites/:domain/reports/summary', getWebsiteReportSummary);

// ─── Reviews (auth required) ──────────────────────────────────────────────────
// POST /api/websites/:domain/reviews
router.post(
  '/websites/:domain/reviews',
  authenticateUser,
  reviewLimiter,
  submitReviewRules,
  submitReview
);

// PUT /api/reviews/:id
router.put('/reviews/:id', authenticateUser, updateReviewRules, updateReview);

// DELETE /api/reviews/:id
router.delete('/reviews/:id', authenticateUser, deleteReview);

// POST /api/reviews/:id/helpful
router.post('/reviews/:id/helpful', authenticateUser, markHelpful);

// ─── Reports (auth required) ──────────────────────────────────────────────────
// POST /api/websites/:domain/reports
router.post(
  '/websites/:domain/reports',
  authenticateUser,
  reviewLimiter,
  submitReportRules,
  submitReport
);

module.exports = router;
