/**
 * Review.js — User reviews for analyzed websites.
 *
 * One user can submit one review per website.
 * The compound unique index on (websiteId, userId) enforces this at DB level.
 * If a user wants to re-review, they must update (PUT) their existing review.
 *
 * Statuses:
 *   ACTIVE   — Visible to all users
 *   REMOVED  — Removed by admin for policy violation
 */

const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema(
  {
    websiteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Website',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },

    // 1-5 star rating
    rating: {
      type: Number,
      required: [true, 'Rating is required'],
      min: [1, 'Rating must be at least 1'],
      max: [5, 'Rating must be at most 5'],
    },

    // Optional title for the review
    title: {
      type: String,
      trim: true,
      maxlength: [100, 'Review title must be at most 100 characters'],
      default: null,
    },

    // Review body
    comment: {
      type: String,
      required: [true, 'Review comment is required'],
      trim: true,
      minlength: [10, 'Review must be at least 10 characters'],
      maxlength: [1000, 'Review must be at most 1000 characters'],
    },

    // How many other users found this review helpful
    helpfulCount: {
      type: Number,
      default: 0,
    },

    // Moderation status
    status: {
      type: String,
      enum: ['ACTIVE', 'REMOVED'],
      default: 'ACTIVE',
    },
  },
  {
    timestamps: true,
    toJSON: { versionKey: false },
  }
);

// Enforce one review per user per website at the database level
reviewSchema.index({ websiteId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.model('Review', reviewSchema);
