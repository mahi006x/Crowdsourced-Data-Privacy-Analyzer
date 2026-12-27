/**
 * adminController.js — Admin-only management operations.
 *
 * ALL functions in this controller require:
 *   authenticateUser + requireRole('ADMIN') middleware
 *
 * Capabilities:
 *   - Dashboard statistics
 *   - View, filter, update, and delete reports
 *   - Remove abusive reviews
 *   - Blacklist / un-blacklist / mark risky websites
 *   - View analytics insights
 */

const Website = require('../models/Website');
const Review = require('../models/Review');
const Report = require('../models/Report');
const { validationResult } = require('express-validator');
const User = require('../models/User');
const cache = require('../services/analysisCache');
const { sendSuccess, sendError } = require('../utils/response');
const logger = require('../utils/logger');

// ─── Statistics ───────────────────────────────────────────────────────────────

/**
 * GET /api/admin/statistics
 * Returns aggregate counts for the dashboard.
 */
async function getStatistics(req, res, next) {
  try {
    const [totalUsers, totalWebsites, totalReviews, totalReports, blacklisted, highRisk] =
      await Promise.all([
        User.countDocuments(),
        Website.countDocuments(),
        Review.countDocuments({ status: 'ACTIVE' }),
        Report.countDocuments({ status: { $ne: 'REJECTED' } }),
        Website.countDocuments({ isBlacklisted: true }),
        Website.countDocuments({ riskLevel: { $in: ['HIGH', 'CRITICAL'] } }),
      ]);

    return sendSuccess(res, {
      totalUsers,
      totalWebsites,
      totalReviews,
      totalReports,
      blacklisted,
      highRisk,
    });
  } catch (err) {
    next(err);
  }
}

// ─── Reports ──────────────────────────────────────────────────────────────────

/**
 * GET /api/admin/reports
 * List all reports with optional status/severity filters.
 */
async function getReports(req, res, next) {
  try {
    const { status, severity, page = 1, limit = 20 } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (severity) filter.severity = severity;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [reports, total] = await Promise.all([
      Report.find(filter)
        .populate('websiteId', 'domain')
        .populate('userId', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit)),
      Report.countDocuments(filter),
    ]);

    return sendSuccess(res, { reports, total, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/admin/reports/:id
 * Update a report's status and optional admin note.
 */
async function updateReport(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return sendError(res, 'Validation failed.', 400, errors.array().map((e) => e.msg));
    }

    const { status, adminNote } = req.body;
    const validStatuses = ['PENDING', 'REVIEWED', 'RESOLVED', 'REJECTED'];
    if (status && !validStatuses.includes(status)) {
      return sendError(res, `Invalid status. Must be one of: ${validStatuses.join(', ')}`, 400);
    }

    const update = {};
    if (status) update.status = status;
    if (adminNote !== undefined) update.adminNote = adminNote;

    const report = await Report.findByIdAndUpdate(req.params.id, update, { new: true });
    if (!report) return sendError(res, 'Report not found.', 404);

    logger.info('Admin updated report', { reportId: req.params.id, adminId: req.user.userId, status });
    return sendSuccess(res, { report }, 'Report updated.');
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/admin/reports/:id
 * Permanently delete a report and decrement the website's totalReports.
 */
async function deleteReport(req, res, next) {
  try {
    const report = await Report.findByIdAndDelete(req.params.id);
    if (!report) return sendError(res, 'Report not found.', 404);

    // Decrement the website's totalReports count (don't go below 0)
    await Website.findByIdAndUpdate(report.websiteId, {
      $inc: { totalReports: -1 },
    });
    // Clamp at 0 to prevent negative counts
    await Website.findOneAndUpdate(
      { _id: report.websiteId, totalReports: { $lt: 0 } },
      { $set: { totalReports: 0 } }
    );

    logger.info('Admin deleted report', { reportId: req.params.id, adminId: req.user.userId });
    return sendSuccess(res, null, 'Report deleted.');
  } catch (err) {
    next(err);
  }
}

// ─── Reviews ──────────────────────────────────────────────────────────────────

/**
 * GET /api/admin/reviews
 * List all reviews (including removed ones).
 */
async function getReviews(req, res, next) {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const filter = {};
    if (status) filter.status = status;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [reviews, total] = await Promise.all([
      Review.find(filter)
        .populate('websiteId', 'domain')
        .populate('userId', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit)),
      Review.countDocuments(filter),
    ]);

    return sendSuccess(res, { reviews, total, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/admin/reviews/:id
 * Mark a review as REMOVED (soft delete — preserves the record for audit).
 */
async function removeReview(req, res, next) {
  try {
    const review = await Review.findByIdAndUpdate(
      req.params.id,
      { status: 'REMOVED' },
      { new: true }
    ).populate('websiteId');

    if (!review) return sendError(res, 'Review not found.', 404);

    // Recompute the website's rating excluding the removed review
    const website = review.websiteId;
    if (website) {
      const result = await Review.aggregate([
        { $match: { websiteId: website._id, status: 'ACTIVE' } },
        { $group: { _id: null, avgRating: { $avg: '$rating' }, total: { $sum: 1 } } },
      ]);
      const communityRating = result.length > 0 ? parseFloat(result[0].avgRating.toFixed(2)) : null;
      const totalReviews = result.length > 0 ? result[0].total : 0;
      await Website.findByIdAndUpdate(website._id, { communityRating, totalReviews });
      cache.invalidate(website.domain);
    }

    logger.info('Admin removed review', { reviewId: req.params.id, adminId: req.user.userId });
    return sendSuccess(res, null, 'Review removed.');
  } catch (err) {
    next(err);
  }
}

// ─── Websites ─────────────────────────────────────────────────────────────────

/**
 * GET /api/admin/websites
 * List all websites with their risk levels and status.
 */
async function getWebsites(req, res, next) {
  try {
    const { riskLevel, isBlacklisted, page = 1, limit = 20 } = req.query;
    const filter = {};
    if (riskLevel) filter.riskLevel = riskLevel;
    if (isBlacklisted !== undefined) filter.isBlacklisted = isBlacklisted === 'true';

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [websites, total] = await Promise.all([
      Website.find(filter).sort({ riskScore: -1 }).skip(skip).limit(parseInt(limit)),
      Website.countDocuments(filter),
    ]);

    return sendSuccess(res, { websites, total, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/admin/websites/:id
 * Blacklist, un-blacklist, or mark a website as risky.
 * Updates are logged with the admin's user ID.
 */
async function updateWebsite(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return sendError(res, 'Validation failed.', 400, errors.array().map((e) => e.msg));
    }

    const { isBlacklisted, blacklistReason, isRisky, riskyReason } = req.body;

    const update = {};
    if (isBlacklisted !== undefined) {
      update.isBlacklisted = isBlacklisted;
      update.blacklistReason = isBlacklisted ? (blacklistReason || null) : null;
      update.blacklistedBy = isBlacklisted ? req.user.userId : null;
      update.blacklistedAt = isBlacklisted ? new Date() : null;
    }
    if (isRisky !== undefined) {
      update.isRisky = isRisky;
      update.riskyReason = isRisky ? (riskyReason || null) : null;
    }

    const website = await Website.findByIdAndUpdate(req.params.id, update, { new: true });
    if (!website) return sendError(res, 'Website not found.', 404);

    // Invalidate cache so extension gets fresh blacklist status immediately
    cache.invalidate(website.domain);

    logger.info('Admin updated website', {
      websiteId: req.params.id,
      domain: website.domain,
      adminId: req.user.userId,
      changes: update,
    });

    return sendSuccess(res, { website }, 'Website updated.');
  } catch (err) {
    next(err);
  }
}

// ─── Insights ─────────────────────────────────────────────────────────────────

/**
 * GET /api/admin/insights
 * Top flagged, highest-risk, and risk distribution data.
 */
async function getInsights(req, res, next) {
  try {
    const [topReported, highestRisk, riskDistribution, pendingReports] = await Promise.all([
      Website.find({ totalReports: { $gt: 0 } })
        .sort({ totalReports: -1 })
        .limit(10)
        .select('domain totalReports riskLevel isBlacklisted'),

      Website.find({ riskLevel: { $in: ['HIGH', 'CRITICAL'] } })
        .sort({ riskScore: -1 })
        .limit(10)
        .select('domain riskScore riskLevel totalReports totalReviews'),

      Website.aggregate([
        { $group: { _id: '$riskLevel', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),

      Report.countDocuments({ status: 'PENDING' }),
    ]);

    return sendSuccess(res, { topReported, highestRisk, riskDistribution, pendingReports });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getStatistics,
  getReports,
  updateReport,
  deleteReport,
  getReviews,
  removeReview,
  getWebsites,
  updateWebsite,
  getInsights,
};
