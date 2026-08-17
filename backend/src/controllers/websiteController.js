/**
 * websiteController.js — Website analysis submission and data retrieval.
 *
 * Key responsibilities:
 *   1. Accept analysis data from the extension content script
 *   2. Upsert Website document with latest analysis results
 *   3. Store a WebsiteAnalysis historical snapshot
 *   4. Recompute risk score using the risk engine
 *   5. Serve website info, reviews, and reports to the popup
 *
 * Cache behaviour:
 *   GET /api/websites/:domain returns cached data if available (< 1 hour old)
 *   POST /api/analyze always writes fresh data and updates the cache
 */

const { validationResult } = require('express-validator');
const Website = require('../models/Website');
const Review = require('../models/Review');
const Report = require('../models/Report');
const WebsiteAnalysis = require('../models/WebsiteAnalysis');
const { calculateRisk } = require('../services/riskEngine');
const cache = require('../services/analysisCache');
const { sendSuccess, sendError } = require('../utils/response');
const logger = require('../utils/logger');

/**
 * Extract and normalize the domain (hostname) from a full URL string.
 * @param {string} urlStr
 * @returns {string|null} lowercase domain or null if invalid
 */
function extractDomain(urlStr) {
  try {
    return new URL(urlStr).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

/**
 * POST /api/analyze
 * Receives analysis data from the content script and computes + stores a risk score.
 * This endpoint does NOT require authentication (anonymous analysis is allowed).
 */
async function submitAnalysis(req, res, next) {
  try {
    const {
      url,
      httpsEnabled,
      cookieCount = 0,
      trackerCount = 0,
      trackerCategories = {},
      securityHeaders = {},
      suspiciousSignals = [],
    } = req.body;

    if (!url) return sendError(res, 'URL is required.', 400);

    const domain = extractDomain(url);
    if (!domain) return sendError(res, 'Invalid URL provided.', 400);

    // Fetch current community data to include in risk calculation
    let website = await Website.findOne({ domain });
    const communityRating = website?.communityRating ?? null;
    const totalReports = website?.totalReports ?? 0;
    const isBlacklisted = website?.isBlacklisted ?? false;

    // Calculate risk scores
    const risk = calculateRisk({
      httpsEnabled,
      cookieCount,
      trackerCount,
      securityHeaders,
      suspiciousSignals,
      communityRating,
      totalReports,
      isBlacklisted,
    });

    // Upsert the Website document with the latest analysis
    website = await Website.findOneAndUpdate(
      { domain },
      {
        $set: {
          domain,
          privacyScore: risk.privacyScore,
          riskScore: risk.riskScore,
          riskLevel: risk.riskLevel,
          httpsEnabled,
          cookieCount,
          trackerCount,
          securityHeaders,
          suspiciousSignals,
          positiveSignals: risk.positiveSignals,
          warningSignals: risk.warningSignals,
          criticalSignals: risk.criticalSignals,
          lastAnalyzedAt: new Date(),
        },
      },
      { upsert: true, new: true }
    );

    // Store a historical analysis snapshot
    await WebsiteAnalysis.create({
      websiteId: website._id,
      httpsEnabled,
      cookieCount,
      trackerCount,
      trackerCategories,
      securityHeaders,
      suspiciousSignals,
      privacyScore: risk.privacyScore,
      riskScore: risk.riskScore,
      riskLevel: risk.riskLevel,
    });

    // Update cache with the fresh result
    cache.set(domain, website.toJSON());

    logger.info('Analysis stored', { domain, riskLevel: risk.riskLevel, privacyScore: risk.privacyScore });

    return sendSuccess(res, {
      domain,
      privacyScore: risk.privacyScore,
      riskScore: risk.riskScore,
      riskLevel: risk.riskLevel,
      positiveSignals: risk.positiveSignals,
      warningSignals: risk.warningSignals,
      criticalSignals: risk.criticalSignals,
      isBlacklisted: website.isBlacklisted,
      blacklistReason: website.blacklistReason,
    }, 'Analysis recorded.', 201);
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/websites/:domain
 * Return stored website info, risk score, and community data.
 * Returns 404 if the website has never been analyzed.
 */
async function getWebsite(req, res, next) {
  try {
    const domain = req.params.domain.toLowerCase();

    // Check cache first
    const cached = cache.get(domain);
    const cacheAge = cache.getCacheAge(domain);

    if (cached) {
      return sendSuccess(res, { ...cached, cachedAt: cacheAge, fromCache: true });
    }

    const website = await Website.findOne({ domain });
    if (!website) {
      return sendError(res, 'Website has not been analyzed yet.', 404);
    }

    // Populate cache for next request
    cache.set(domain, website.toJSON());

    return sendSuccess(res, { ...website.toJSON(), fromCache: false });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/websites/:domain/reviews
 * Return active reviews for a website, newest first.
 */
async function getWebsiteReviews(req, res, next) {
  try {
    const domain = req.params.domain.toLowerCase();

    const website = await Website.findOne({ domain });
    if (!website) {
      return sendSuccess(res, { reviews: [], total: 0 });
    }

    const reviews = await Review.find({ websiteId: website._id, status: 'ACTIVE' })
      .populate('userId', 'name') // Only expose user's name, not email
      .sort({ createdAt: -1 })
      .limit(50);

    return sendSuccess(res, { reviews, total: reviews.length });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/websites/:domain/reports
 * Return report count and severity breakdown for a website (not full report details).
 * Full reports are visible only to admins.
 */
async function getWebsiteReportSummary(req, res, next) {
  try {
    const domain = req.params.domain.toLowerCase();

    const website = await Website.findOne({ domain });
    if (!website) {
      return sendSuccess(res, { totalReports: 0, severityBreakdown: {} });
    }

    // Aggregate report counts by severity
    const breakdown = await Report.aggregate([
      { $match: { websiteId: website._id, status: { $ne: 'REJECTED' } } },
      { $group: { _id: '$severity', count: { $sum: 1 } } },
    ]);

    const severityBreakdown = {};
    for (const { _id, count } of breakdown) {
      severityBreakdown[_id] = count;
    }

    return sendSuccess(res, {
      totalReports: website.totalReports,
      severityBreakdown,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { submitAnalysis, getWebsite, getWebsiteReviews, getWebsiteReportSummary };
