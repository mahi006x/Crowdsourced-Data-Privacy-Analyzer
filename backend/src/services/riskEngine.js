/**
 * riskEngine.js — Privacy and Risk Scoring Engine.
 *
 * PURPOSE:
 *   Combines technical privacy signals (from the extension content script)
 *   with community reputation data (reviews and reports from the database)
 *   to produce a scored, explainable risk assessment.
 *
 * IMPORTANT DISCLAIMER:
 *   Scores are informational estimates based on available heuristics.
 *   They do NOT definitively prove a website is safe or malicious.
 *   Users should exercise their own judgement.
 *
 * ─── SCORING FORMULA ─────────────────────────────────────────────────────────
 *
 * Privacy Score (0–100, higher = more private):
 *   Base:                          50
 *   HTTPS enabled:                 +20
 *   HTTPS disabled:                -20
 *   Per tracker detected:          -4 (max deduction -28)
 *   Cookie count > 10:             -5
 *   Cookie count > 20:             -10 (replaces above)
 *   Per security header present:   +4 (max +16, 4 headers checked)
 *   Suspicious domain signals:     -8 per signal (max -24)
 *   Community rating >= 4:         +5
 *   Community rating < 2:          -15
 *   Community rating 2–3:          -8
 *   Total reports > 0:             -5 per report (max -20)
 *   Blacklisted:                   Score forced to 0
 *
 * Risk Score (0–100, higher = riskier):
 *   100 - privacyScore
 *
 * Risk Level:
 *   privacyScore 80–100 → LOW
 *   privacyScore 60–79  → MODERATE
 *   privacyScore 40–59  → HIGH
 *   privacyScore 0–39   → CRITICAL
 * ─────────────────────────────────────────────────────────────────────────────
 */

/**
 * @typedef {Object} AnalysisInput
 * @property {boolean} httpsEnabled
 * @property {number}  cookieCount
 * @property {number}  trackerCount
 * @property {Object}  securityHeaders   — { csp, hsts, xFrameOptions, referrerPolicy, ... }
 * @property {string[]} suspiciousSignals — human-readable domain heuristic flags
 * @property {number|null} communityRating — avg review rating (1–5) or null
 * @property {number} totalReports
 * @property {boolean} isBlacklisted
 */

/**
 * @typedef {Object} RiskResult
 * @property {number}   privacyScore     — 0–100
 * @property {number}   riskScore        — 0–100
 * @property {'LOW'|'MODERATE'|'HIGH'|'CRITICAL'} riskLevel
 * @property {string[]} positiveSignals
 * @property {string[]} warningSignals
 * @property {string[]} criticalSignals
 */

/**
 * Calculate the privacy and risk scores for a website.
 * @param {AnalysisInput} input
 * @returns {RiskResult}
 */
function calculateRisk(input) {
  const {
    httpsEnabled,
    cookieCount = 0,
    trackerCount = 0,
    securityHeaders = {},
    suspiciousSignals = [],
    communityRating = null,
    totalReports = 0,
    isBlacklisted = false,
  } = input;

  // Short-circuit: blacklisted sites get a score of 0
  if (isBlacklisted) {
    return {
      privacyScore: 0,
      riskScore: 100,
      riskLevel: 'CRITICAL',
      positiveSignals: [],
      warningSignals: [],
      criticalSignals: ['This website has been blacklisted by administrators.'],
    };
  }

  let score = 50; // Neutral baseline
  const positiveSignals = [];
  const warningSignals = [];
  const criticalSignals = [];

  // ── HTTPS ──────────────────────────────────────────────────────────────────
  if (httpsEnabled) {
    score += 20;
    positiveSignals.push('HTTPS is enabled — connection is encrypted.');
  } else {
    score -= 20;
    criticalSignals.push('HTTPS is NOT enabled — data is transmitted in plain text.');
  }

  // ── Trackers ───────────────────────────────────────────────────────────────
  if (trackerCount > 0) {
    const deduction = Math.min(trackerCount * 4, 28);
    score -= deduction;
    if (trackerCount >= 7) {
      criticalSignals.push(`${trackerCount} tracker patterns detected (high tracking activity).`);
    } else {
      warningSignals.push(`${trackerCount} tracker pattern(s) detected in page scripts.`);
    }
  } else {
    positiveSignals.push('No known tracker patterns detected.');
  }

  // ── Cookies ────────────────────────────────────────────────────────────────
  if (cookieCount > 20) {
    score -= 10;
    warningSignals.push(`${cookieCount} first-party cookies detected (unusually high).`);
  } else if (cookieCount > 10) {
    score -= 5;
    warningSignals.push(`${cookieCount} first-party cookies detected.`);
  } else {
    positiveSignals.push(`Cookie usage appears normal (${cookieCount} detected).`);
  }

  // ── Security Headers ───────────────────────────────────────────────────────
  // Check 4 important headers; each present one adds +4 points
  const HEADERS_TO_CHECK = [
    ['csp', 'Content-Security-Policy (CSP)'],
    ['hsts', 'HTTP Strict Transport Security (HSTS)'],
    ['xFrameOptions', 'X-Frame-Options'],
    ['referrerPolicy', 'Referrer-Policy'],
  ];

  let headersPresent = 0;
  for (const [key, label] of HEADERS_TO_CHECK) {
    if (securityHeaders[key] === 'present') {
      headersPresent++;
      positiveSignals.push(`${label} header is present.`);
    } else if (securityHeaders[key] === 'missing') {
      warningSignals.push(`${label} header is missing.`);
    }
    // 'unknown' means the extension couldn't check — we don't penalize for this
  }
  score += headersPresent * 4;

  // ── Suspicious Domain Signals ──────────────────────────────────────────────
  const domainDeduction = Math.min(suspiciousSignals.length * 8, 24);
  if (suspiciousSignals.length > 0) {
    score -= domainDeduction;
    for (const signal of suspiciousSignals) {
      warningSignals.push(`Suspicious domain signal: ${signal}`);
    }
  }

  // ── Community Rating ───────────────────────────────────────────────────────
  if (communityRating !== null) {
    if (communityRating >= 4) {
      score += 5;
      positiveSignals.push(`Community trust rating: ${communityRating.toFixed(1)}/5 (positive).`);
    } else if (communityRating < 2) {
      score -= 15;
      criticalSignals.push(`Community trust rating: ${communityRating.toFixed(1)}/5 (very low).`);
    } else {
      score -= 8;
      warningSignals.push(`Community trust rating: ${communityRating.toFixed(1)}/5 (below average).`);
    }
  } else {
    warningSignals.push('No community reviews yet — exercise caution.');
  }

  // ── Reports ────────────────────────────────────────────────────────────────
  if (totalReports > 0) {
    const reportDeduction = Math.min(totalReports * 5, 20);
    score -= reportDeduction;
    if (totalReports >= 3) {
      criticalSignals.push(`${totalReports} community reports filed against this website.`);
    } else {
      warningSignals.push(`${totalReports} community report(s) filed against this website.`);
    }
  } else {
    positiveSignals.push('No community reports filed against this website.');
  }

  // ── Final Score ────────────────────────────────────────────────────────────
  const privacyScore = Math.max(0, Math.min(100, Math.round(score)));
  const riskScore = 100 - privacyScore;
  const riskLevel = getRiskLevel(privacyScore);

  return { privacyScore, riskScore, riskLevel, positiveSignals, warningSignals, criticalSignals };
}

/**
 * Map a privacy score to a human-readable risk level.
 * @param {number} privacyScore — 0 to 100
 * @returns {'LOW'|'MODERATE'|'HIGH'|'CRITICAL'}
 */
function getRiskLevel(privacyScore) {
  if (privacyScore >= 80) return 'LOW';
  if (privacyScore >= 60) return 'MODERATE';
  if (privacyScore >= 40) return 'HIGH';
  return 'CRITICAL';
}

/**
 * Return the color associated with a risk level (for UI use).
 * @param {'LOW'|'MODERATE'|'HIGH'|'CRITICAL'} level
 * @returns {string} CSS color
 */
function getRiskColor(level) {
  const colors = {
    LOW: '#22c55e',
    MODERATE: '#f59e0b',
    HIGH: '#ef4444',
    CRITICAL: '#7f1d1d',
  };
  return colors[level] || '#6b7280';
}

module.exports = { calculateRisk, getRiskLevel, getRiskColor };
