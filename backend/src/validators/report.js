/**
 * validators/report.js — Input validation for report submission.
 */

const { body } = require('express-validator');
const { VALID_REASONS } = require('../models/Report');

const submitReportRules = [
  body('reason')
    .notEmpty().withMessage('Report reason is required.')
    .isIn(VALID_REASONS)
    .withMessage(`Reason must be one of: ${VALID_REASONS.join(', ')}`),

  body('description')
    .optional()
    .trim()
    .isLength({ max: 500 }).withMessage('Description must be at most 500 characters.'),
];

module.exports = { submitReportRules };
