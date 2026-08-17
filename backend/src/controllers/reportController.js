/**
 * reportController.js — Submit user reports against websites.
 *
 * Business rules:
 *   - One report per authenticated user per website (unique index on websiteId+userId)
 *   - Report severity is auto-assigned based on reason (see Report model)
 *   - The website's totalReports count is incremented on submission
 */

const { validationResult } = require('express-validator');
const Report = require('../models/Report');
const Website = require('../models/Website');
const { sendSuccess, sendError } = require('../utils/response');
const logger = require('../utils/logger');

/**
 * POST /api/websites/:domain/reports
 * Submit a report against a website. Authenticated users only.
 */
async function submitReport(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return sendError(res, 'Validation failed.', 400, errors.array().map(e => e.msg));
    }

    const { domain } = req.params;
    const { reason, description } = req.body;

    // Find or create the Website document
    const website = await Website.findOneAndUpdate(
      { domain },
      { $setOnInsert: { domain } },
      { upsert: true, new: true }
    );

    // Check for duplicate report
    const existing = await Report.findOne({
      websiteId: website._id,
      userId: req.user.userId,
    });

    if (existing) {
      return sendError(res, 'You have already reported this website.', 409);
    }

    const report = await Report.create({
      websiteId: website._id,
      userId: req.user.userId,
      reason,
      description: description || null,
    });

    // Increment the website's total report count
    await Website.findByIdAndUpdate(website._id, { $inc: { totalReports: 1 } });

    logger.info('Report submitted', {
      domain,
      userId: req.user.userId,
      reason,
      severity: report.severity,
    });

    return sendSuccess(
      res,
      { reportId: report._id, severity: report.severity },
      'Report submitted. Thank you for helping keep the community safe.',
      201
    );
  } catch (err) {
    next(err);
  }
}

module.exports = { submitReport };
