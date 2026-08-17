/**
 * Website.js — Tracks analyzed websites and their aggregated reputation.
 *
 * A Website document is created the first time a site is analyzed, reviewed,
 * or reported. The domain field is the hostname (e.g. "example.com") which
 * acts as the stable identifier for a website across different URLs.
 *
 * Aggregated fields (communityRating, totalReviews, totalReports) are
 * updated whenever a review or report is added/removed.
 */

const mongoose = require('mongoose');

// Security header presence is stored as an object (present/missing/unknown)
const headerStatusSchema = new mongoose.Schema(
  {
    csp: { type: String, enum: ['present', 'missing', 'unknown'], default: 'unknown' },
    hsts: { type: String, enum: ['present', 'missing', 'unknown'], default: 'unknown' },
    xContentTypeOptions: { type: String, enum: ['present', 'missing', 'unknown'], default: 'unknown' },
    xFrameOptions: { type: String, enum: ['present', 'missing', 'unknown'], default: 'unknown' },
    referrerPolicy: { type: String, enum: ['present', 'missing', 'unknown'], default: 'unknown' },
    permissionsPolicy: { type: String, enum: ['present', 'missing', 'unknown'], default: 'unknown' },
  },
  { _id: false }
);

const websiteSchema = new mongoose.Schema(
  {
    // The canonical domain (hostname), e.g. "google.com"
    domain: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    // ─── Latest Analysis Results ────────────────────────────────────────────

    // Technical privacy score (0-100, higher = more private)
    privacyScore: { type: Number, min: 0, max: 100, default: null },

    // Overall risk score (0-100, higher = more risky)
    riskScore: { type: Number, min: 0, max: 100, default: null },

    // Human-readable risk level
    riskLevel: {
      type: String,
      enum: ['LOW', 'MODERATE', 'HIGH', 'CRITICAL', null],
      default: null,
    },

    // Was HTTPS detected?
    httpsEnabled: { type: Boolean, default: null },

    // Number of JS-accessible (first-party) cookies detected
    cookieCount: { type: Number, default: null },

    // Number of tracker patterns detected in scripts/iframes
    trackerCount: { type: Number, default: null },

    // Presence of important security response headers
    securityHeaders: { type: headerStatusSchema, default: () => ({}) },

    // Suspicious domain signals (array of human-readable reasons)
    suspiciousSignals: { type: [String], default: [] },

    // Explainable signals for the risk score
    positiveSignals: { type: [String], default: [] },
    warningSignals: { type: [String], default: [] },
    criticalSignals: { type: [String], default: [] },

    // When was the last analysis performed?
    lastAnalyzedAt: { type: Date, default: null },

    // ─── Community Reputation ───────────────────────────────────────────────

    // Average of all review ratings (1-5), null if no reviews
    communityRating: { type: Number, min: 1, max: 5, default: null },

    totalReviews: { type: Number, default: 0 },
    totalReports: { type: Number, default: 0 },

    // ─── Admin Controls ─────────────────────────────────────────────────────

    isBlacklisted: { type: Boolean, default: false },
    blacklistReason: { type: String, default: null },
    blacklistedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    blacklistedAt: { type: Date, default: null },

    isRisky: { type: Boolean, default: false },
    riskyReason: { type: String, default: null },
  },
  {
    timestamps: true,
    toJSON: { versionKey: false },
  }
);

// Note: domain index created automatically by unique:true above.
// Additional indexes for admin filtering and blacklist checks.
websiteSchema.index({ isBlacklisted: 1 });
websiteSchema.index({ riskLevel: 1 });

module.exports = mongoose.model('Website', websiteSchema);
