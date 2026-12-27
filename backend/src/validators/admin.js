/**
 * validators/admin.js — Input validation rules for admin PATCH endpoints.
 */

const { body, param } = require('express-validator');

const VALID_REPORT_STATUSES = ['PENDING', 'REVIEWED', 'RESOLVED', 'REJECTED'];
const REPORT_ALLOWED_FIELDS = new Set(['status', 'adminNote']);
const WEBSITE_ALLOWED_FIELDS = new Set([
  'isBlacklisted',
  'blacklistReason',
  'isRisky',
  'riskyReason',
]);

function rejectUnknownFields(allowedSet) {
  return body().custom((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Request body must be a JSON object.');
    }
    const unknown = Object.keys(value).filter((key) => !allowedSet.has(key));
    if (unknown.length > 0) {
      throw new Error(`Unknown field(s): ${unknown.join(', ')}.`);
    }
    return true;
  });
}

const updateReportRules = [
  param('id').isMongoId().withMessage('Invalid report ID.'),

  rejectUnknownFields(REPORT_ALLOWED_FIELDS),

  body('status')
    .optional()
    .isIn(VALID_REPORT_STATUSES)
    .withMessage(`Status must be one of: ${VALID_REPORT_STATUSES.join(', ')}.`),

  body('adminNote')
    .optional({ nullable: true })
    .isString().withMessage('adminNote must be a string.')
    .isLength({ max: 500 }).withMessage('adminNote must be at most 500 characters.'),
];

const updateWebsiteRules = [
  param('id').isMongoId().withMessage('Invalid website ID.'),

  rejectUnknownFields(WEBSITE_ALLOWED_FIELDS),

  body('isBlacklisted')
    .optional()
    .isBoolean({ strict: true }).withMessage('isBlacklisted must be a boolean.'),

  body('blacklistReason')
    .optional({ nullable: true })
    .isString().withMessage('blacklistReason must be a string.')
    .isLength({ max: 500 }).withMessage('blacklistReason must be at most 500 characters.'),

  body('isRisky')
    .optional()
    .isBoolean({ strict: true }).withMessage('isRisky must be a boolean.'),

  body('riskyReason')
    .optional({ nullable: true })
    .isString().withMessage('riskyReason must be a string.')
    .isLength({ max: 500 }).withMessage('riskyReason must be at most 500 characters.'),
];

module.exports = {
  updateReportRules,
  updateWebsiteRules,
  VALID_REPORT_STATUSES,
};
