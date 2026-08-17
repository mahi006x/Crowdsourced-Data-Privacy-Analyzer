/**
 * reviewController.js — Submit, update, delete, and helpful-mark reviews.
 *
 * Business rules:
 *   - One review per authenticated user per website (enforced by DB unique index)
 *   - Users can only edit/delete their OWN reviews
 *   - When a review is added/updated/deleted, the website's communityRating
 *     and totalReviews fields are recomputed from all active reviews
 */

const { validationResult } = require('express-validator');
const Review = require('../models/Review');
const Website = require('../models/Website');
const cache = require('../services/analysisCache');
const { sendSuccess, sendError } = require('../utils/response');
const logger = require('../utils/logger');

/**
 * Recompute and save the Website's communityRating and totalReviews
 * by aggregating all ACTIVE reviews for that website.
 */
async function recomputeWebsiteRating(websiteId) {
  const result = await Review.aggregate([
    { $match: { websiteId, status: 'ACTIVE' } },
    {
      $group: {
        _id: null,
        avgRating: { $avg: '$rating' },
        total: { $sum: 1 },
      },
    },
  ]);

  const communityRating = result.length > 0 ? parseFloat(result[0].avgRating.toFixed(2)) : null;
  const totalReviews = result.length > 0 ? result[0].total : 0;

  await Website.findByIdAndUpdate(websiteId, { communityRating, totalReviews });
}

/**
 * POST /api/websites/:domain/reviews
 * Submit a new review. Authenticated users only.
 * If the user already reviewed this site, returns 409 with a message
 * to use PUT to update their existing review.
 */
async function submitReview(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return sendError(res, 'Validation failed.', 400, errors.array().map(e => e.msg));
    }

    const { domain } = req.params;
    const { rating, title, comment } = req.body;

    // Find or create the Website document for this domain
    let website = await Website.findOneAndUpdate(
      { domain },
      { $setOnInsert: { domain } },
      { upsert: true, new: true }
    );

    // Check if user already has a review for this website
    const existing = await Review.findOne({
      websiteId: website._id,
      userId: req.user.userId,
    });

    if (existing) {
      return sendError(
        res,
        'You have already reviewed this website. Use the edit option to update your review.',
        409
      );
    }

    const review = await Review.create({
      websiteId: website._id,
      userId: req.user.userId,
      rating,
      title: title || null,
      comment,
    });

    await recomputeWebsiteRating(website._id);
    // Invalidate cache so next popup fetch gets fresh community rating
    cache.invalidate(domain);

    logger.info('Review submitted', { domain, userId: req.user.userId, rating });

    const populatedReview = await Review.findById(review._id).populate('userId', 'name');
    return sendSuccess(res, { review: populatedReview }, 'Review submitted successfully.', 201);
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/reviews/:id
 * Update the authenticated user's own review.
 */
async function updateReview(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return sendError(res, 'Validation failed.', 400, errors.array().map(e => e.msg));
    }

    const review = await Review.findById(req.params.id).populate('websiteId');
    if (!review) return sendError(res, 'Review not found.', 404);

    // Users can only edit their own reviews
    if (review.userId.toString() !== req.user.userId) {
      return sendError(res, 'You can only edit your own reviews.', 403);
    }

    const { rating, title, comment } = req.body;
    if (rating !== undefined) review.rating = rating;
    if (title !== undefined) review.title = title;
    if (comment !== undefined) review.comment = comment;

    await review.save();
    await recomputeWebsiteRating(review.websiteId._id);
    cache.invalidate(review.websiteId.domain);

    return sendSuccess(res, { review }, 'Review updated successfully.');
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/reviews/:id
 * Delete the authenticated user's own review.
 * Admins can delete any review (handled in adminController).
 */
async function deleteReview(req, res, next) {
  try {
    const review = await Review.findById(req.params.id).populate('websiteId');
    if (!review) return sendError(res, 'Review not found.', 404);

    if (review.userId.toString() !== req.user.userId) {
      return sendError(res, 'You can only delete your own reviews.', 403);
    }

    const domain = review.websiteId?.domain;
    const websiteId = review.websiteId?._id;

    await Review.findByIdAndDelete(req.params.id);
    if (websiteId) {
      await recomputeWebsiteRating(websiteId);
      if (domain) cache.invalidate(domain);
    }

    return sendSuccess(res, null, 'Review deleted successfully.');
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/reviews/:id/helpful
 * Increment the helpfulCount on a review.
 * Authenticated users only (one-click, no duplicate prevention for simplicity).
 */
async function markHelpful(req, res, next) {
  try {
    const review = await Review.findById(req.params.id);
    if (!review) return sendError(res, 'Review not found.', 404);

    review.helpfulCount += 1;
    await review.save();

    return sendSuccess(res, { helpfulCount: review.helpfulCount }, 'Marked as helpful.');
  } catch (err) {
    next(err);
  }
}

module.exports = { submitReview, updateReview, deleteReview, markHelpful };
