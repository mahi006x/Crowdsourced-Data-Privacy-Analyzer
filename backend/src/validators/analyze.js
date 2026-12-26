/**
 * validators/analyze.js — Input validation for POST /api/analyze.
 */

const { body } = require('express-validator');

const ALLOWED_HEADER_STATUSES = ['present', 'missing', 'unknown'];

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.prototype.toString.call(value) === '[object Object]';
}

const analyzeRules = [
  body('hostname')
    .optional()
    .isString().withMessage('hostname must be a string.')
    .trim()
    .notEmpty().withMessage('hostname cannot be empty.')
    .isLength({ max: 253 }).withMessage('hostname must be at most 253 characters.')
    .custom((value) => {
      if (/[\/?#\s:@]/.test(value)) {
        throw new Error('hostname must not include protocol, path, or query string.');
      }
      return true;
    }),

  body('url')
    .optional()
    .isString().withMessage('URL must be a string.')
    .isLength({ max: 2048 }).withMessage('URL must be at most 2048 characters.')
    .custom((value) => {
      try {
        const parsed = new URL(value);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          throw new Error('URL must use http or https protocol.');
        }
        return true;
      } catch (err) {
        if (err.message === 'URL must use http or https protocol.') throw err;
        throw new Error('Invalid URL provided.');
      }
    }),

  body().custom((value) => {
    if (!value || (!value.hostname && !value.url)) {
      throw new Error('hostname or url is required.');
    }
    return true;
  }),

  body('httpsEnabled')
    .exists({ checkNull: true }).withMessage('httpsEnabled is required.')
    .isBoolean({ strict: true }).withMessage('httpsEnabled must be a boolean.'),

  body('cookieCount')
    .optional()
    .isInt({ min: 0, max: 500 }).withMessage('cookieCount must be an integer between 0 and 500.')
    .custom((val) => typeof val === 'number').withMessage('cookieCount must be a number.'),

  body('trackerCount')
    .optional()
    .isInt({ min: 0, max: 100 }).withMessage('trackerCount must be an integer between 0 and 100.')
    .custom((val) => typeof val === 'number').withMessage('trackerCount must be a number.'),

  body('trackerCategories')
    .optional()
    .custom((value) => {
      if (!isPlainObject(value)) {
        throw new Error('trackerCategories must be a plain object.');
      }
      const keys = Object.keys(value);
      if (keys.length > 20) {
        throw new Error('trackerCategories must have at most 20 keys.');
      }
      for (const key of keys) {
        const v = value[key];
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
          throw new Error(`trackerCategories.${key} must be a non-negative finite number.`);
        }
      }
      return true;
    }),

  body('securityHeaders')
    .optional()
    .custom((value) => {
      if (!isPlainObject(value)) {
        throw new Error('securityHeaders must be a plain object.');
      }
      const keys = Object.keys(value);
      if (keys.length > 10) {
        throw new Error('securityHeaders must have at most 10 keys.');
      }
      for (const key of keys) {
        if (!ALLOWED_HEADER_STATUSES.includes(value[key])) {
          throw new Error(
            `securityHeaders.${key} must be one of: ${ALLOWED_HEADER_STATUSES.join(', ')}.`
          );
        }
      }
      return true;
    }),

  body('suspiciousSignals')
    .optional()
    .isArray({ max: 10 }).withMessage('suspiciousSignals must be an array with at most 10 items.')
    .custom((arr) => {
      for (let i = 0; i < arr.length; i++) {
        if (typeof arr[i] !== 'string') {
          throw new Error(`suspiciousSignals[${i}] must be a string.`);
        }
        if (arr[i].length > 200) {
          throw new Error(`suspiciousSignals[${i}] must be at most 200 characters.`);
        }
      }
      return true;
    }),

  body('reporterId')
    .optional({ nullable: true })
    .isString().withMessage('reporterId must be a string.')
    .isLength({ max: 128 }).withMessage('reporterId must be at most 128 characters.'),
];

module.exports = { analyzeRules, ALLOWED_HEADER_STATUSES };
