/**
 * Report.js — User reports for potentially malicious or suspicious websites.
 *
 * Users can report a site once per reason category. Admins review reports
 * and update their status. Severity is automatically assigned based on
 * the selected reason.
 *
 * Report Reasons (predefined to prevent arbitrary abuse reasons):
 *   PHISHING, SCAM, MALWARE, FAKE_WEBSITE, SUSPICIOUS_LOGIN,
 *   PRIVACY_VIOLATION, EXCESSIVE_TRACKING, OTHER
 *
 * Severities: LOW, MEDIUM, HIGH, CRITICAL
 *
 * Statuses: PENDING, REVIEWED, RESOLVED, REJECTED
 */

const mongoose = require('mongoose');

// Map each reason to a severity level
const REASON_SEVERITY = {
  PHISHING: 'CRITICAL',
  MALWARE: 'CRITICAL',
  SCAM: 'HIGH',
  FAKE_WEBSITE: 'HIGH',
  SUSPICIOUS_LOGIN: 'HIGH',
  PRIVACY_VIOLATION: 'MEDIUM',
  EXCESSIVE_TRACKING: 'MEDIUM',
  OTHER: 'LOW',
};

const VALID_REASONS = Object.keys(REASON_SEVERITY);

const reportSchema = new mongoose.Schema(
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

    reason: {
      type: String,
      required: [true, 'Report reason is required'],
      enum: {
        values: VALID_REASONS,
        message: `Reason must be one of: ${VALID_REASONS.join(', ')}`,
      },
    },

    // Optional free-text description (max 500 chars, validated by express-validator)
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description must be at most 500 characters'],
      default: null,
    },

    // Automatically derived from the reason
    severity: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
    },

    // Admin-managed status
    status: {
      type: String,
      enum: ['PENDING', 'REVIEWED', 'RESOLVED', 'REJECTED'],
      default: 'PENDING',
    },

    // Admin notes on the report (optional)
    adminNote: {
      type: String,
      maxlength: [500, 'Admin note must be at most 500 characters'],
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { versionKey: false },
  }
);

// Auto-assign severity before saving based on reason
reportSchema.pre('save', function (next) {
  if (this.isModified('reason') || this.isNew) {
    this.severity = REASON_SEVERITY[this.reason] || 'LOW';
  }
  next();
});

// One report per user per website (prevents spam)
reportSchema.index({ websiteId: 1, userId: 1 }, { unique: true });

// Fast lookups for admin dashboard
reportSchema.index({ status: 1 });
reportSchema.index({ severity: 1 });

module.exports = mongoose.model('Report', reportSchema);
module.exports.VALID_REASONS = VALID_REASONS;
