/**
 * validators/lookup.js — Input validation for POST /api/websites/lookup.
 */

const { body } = require('express-validator');

const MAX_LOOKUP_DOMAINS = 20;

const lookupRules = [
  body('domains')
    .isArray({ min: 1, max: MAX_LOOKUP_DOMAINS })
    .withMessage(`domains must be an array with 1 to ${MAX_LOOKUP_DOMAINS} hostnames.`)
    .custom((domains) => {
      for (let i = 0; i < domains.length; i++) {
        const value = domains[i];
        if (typeof value !== 'string') {
          throw new Error(`domains[${i}] must be a string hostname.`);
        }
        const trimmed = value.trim();
        if (!trimmed) {
          throw new Error(`domains[${i}] cannot be empty.`);
        }
        if (trimmed.length > 253) {
          throw new Error(`domains[${i}] must be at most 253 characters.`);
        }
        if (/[\/?#\s:@]/.test(trimmed)) {
          throw new Error(`domains[${i}] must be a hostname only (no protocol, path, or query string).`);
        }
      }
      return true;
    }),
];

module.exports = { lookupRules, MAX_LOOKUP_DOMAINS };
