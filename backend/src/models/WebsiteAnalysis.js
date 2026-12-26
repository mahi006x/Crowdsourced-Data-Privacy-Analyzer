/**
 * WebsiteAnalysis.js — Historical record of privacy analysis runs.
 *
 * Every time a website is analyzed, a snapshot is stored here.
 * This allows you to see how a website's privacy signals change over time.
 *
 * The Website document stores the LATEST analysis results.
 * WebsiteAnalysis stores ALL historical snapshots.
 */

const mongoose = require('mongoose');

const websiteAnalysisSchema = new mongoose.Schema(
  {
    websiteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Website',
      required: true,
      index: true,
    },

    // Technical signals captured from the extension content script
    httpsEnabled: { type: Boolean, required: true },

    // Number of JS-accessible (first-party) cookies
    cookieCount: { type: Number, default: 0 },

    // Number of tracker pattern matches detected in script/iframe sources
    trackerCount: { type: Number, default: 0 },

    // Tracker breakdown by category
    trackerCategories: {
      analytics: { type: Number, default: 0 },
      advertising: { type: Number, default: 0 },
      social: { type: Number, default: 0 },
      fingerprinting: { type: Number, default: 0 },
      marketing: { type: Number, default: 0 },
    },

    // Security headers detected (present / missing / unknown)
    securityHeaders: {
      csp: String,
      hsts: String,
      xContentTypeOptions: String,
      xFrameOptions: String,
      referrerPolicy: String,
      permissionsPolicy: String,
    },

    // Domain heuristic signals (array of human-readable flag names)
    suspiciousSignals: { type: [String], default: [] },

    // Computed scores
    privacyScore: { type: Number, min: 0, max: 100 },
    riskScore: { type: Number, min: 0, max: 100 },
    riskLevel: { type: String, enum: ['LOW', 'MODERATE', 'HIGH', 'CRITICAL'] },

    // Optional anonymous reporter ID (random UUID generated once by extension, not linked to any user)
    reporterId: { type: String, default: null, trim: true, maxlength: 128 },

    // When this analysis was performed
    analyzedAt: { type: Date, default: Date.now },
  },
  {
    timestamps: false, // analyzedAt serves as the timestamp
    toJSON: { versionKey: false },
  }
);

// Index for retrieving a website's analysis history in chronological order
websiteAnalysisSchema.index({ websiteId: 1, analyzedAt: -1 });

module.exports = mongoose.model('WebsiteAnalysis', websiteAnalysisSchema);
