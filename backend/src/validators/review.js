/**
 * validators/review.js — Input validation for review submission and update.
 */

const { body } = require('express-validator');

const submitReviewRules = [
  body('rating')
    .notEmpty().withMessage('Rating is required.')
    .isInt({ min: 1, max: 5 }).withMessage('Rating must be a whole number between 1 and 5.')
    .toInt(),

  body('title')
    .optional()
    .trim()
    .isLength({ max: 100 }).withMessage('Title must be at most 100 characters.'),

  body('comment')
    .trim()
    .notEmpty().withMessage('Review comment is required.')
    .isLength({ min: 10, max: 1000 })
    .withMessage('Review must be between 10 and 1000 characters.'),
];

// Update rules: same but all fields optional (user may update just rating or just comment)
const updateReviewRules = [
  body('rating')
    .optional()
    .isInt({ min: 1, max: 5 }).withMessage('Rating must be a whole number between 1 and 5.')
    .toInt(),

  body('title')
    .optional()
    .trim()
    .isLength({ max: 100 }).withMessage('Title must be at most 100 characters.'),

  body('comment')
    .optional()
    .trim()
    .isLength({ min: 10, max: 1000 })
    .withMessage('Review must be between 10 and 1000 characters.'),
];

module.exports = { submitReviewRules, updateReviewRules };
