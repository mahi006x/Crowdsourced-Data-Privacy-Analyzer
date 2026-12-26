/**
 * aggregate.js — Pure aggregation logic for WebsiteAnalysis snapshots.
 *
 * Replaces last-write-wins overwrites on Website so a single client
 * cannot poison a domain's shared privacy score.
 *
 * Strategy:
 *   1. Sort snapshots newest-first (by analyzedAt).
 *   2. If a snapshot has a reporterId, keep only the latest snapshot per reporter.
 *   3. Cap the window to the most recent 20 snapshots.
 *   4. Compute:
 *      - median for numeric signals (cookieCount, trackerCount)
 *      - majority vote for httpsEnabled
 *      - majority vote among 'present'/'missing' for each security header
 *        ('unknown' is treated as no vote; no votes -> 'unknown')
 *      - majority inclusion for suspiciousSignals
 */

const MAX_WINDOW = 20;

const HEADER_KEYS = [
  'csp',
  'hsts',
  'xContentTypeOptions',
  'xFrameOptions',
  'referrerPolicy',
  'permissionsPolicy',
];

/**
 * Compute the median of a numeric array (rounded to nearest integer for counts).
 * Returns 0 if the array is empty.
 * @param {number[]} values
 * @returns {number}
 */
function median(values) {
  const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (nums.length === 0) return 0;

  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * Majority vote for a boolean field across newest-first snapshots.
 * Ties are broken by the most recent snapshot's value.
 * @param {Array<boolean>} valuesNewestFirst
 * @returns {boolean}
 */
function majorityBoolean(valuesNewestFirst) {
  let trueCount = 0;
  let falseCount = 0;
  let latest = null;

  for (const val of valuesNewestFirst) {
    if (typeof val !== 'boolean') continue;
    if (latest === null) latest = val;
    if (val) trueCount++;
    else falseCount++;
  }

  if (latest === null) return false;
  if (trueCount > falseCount) return true;
  if (falseCount > trueCount) return false;
  return latest;
}

/**
 * Majority vote for a security header across newest-first snapshots.
 * 'unknown' (and missing/other values) are treated as no vote.
 * Only 'present' and 'missing' cast votes; if there are no votes, returns 'unknown'.
 * Ties are broken by the most recent vote.
 * @param {Array<string>} valuesNewestFirst
 * @returns {'present'|'missing'|'unknown'}
 */
function majorityHeader(valuesNewestFirst) {
  let presentCount = 0;
  let missingCount = 0;
  let latestVote = null;

  for (const val of valuesNewestFirst) {
    if (val === 'present') {
      if (latestVote === null) latestVote = 'present';
      presentCount++;
    } else if (val === 'missing') {
      if (latestVote === null) latestVote = 'missing';
      missingCount++;
    }
    // 'unknown' and undefined/null do not vote
  }

  if (latestVote === null) return 'unknown';
  if (presentCount > missingCount) return 'present';
  if (missingCount > presentCount) return 'missing';
  return latestVote;
}

/**
 * Aggregate an array of WebsiteAnalysis snapshots into a single set of signals.
 * @param {Array<object>} snapshots
 * @returns {object|null} Aggregated signals, or null if snapshots is empty
 */
function aggregateSnapshots(snapshots) {
  if (!Array.isArray(snapshots) || snapshots.length === 0) {
    return null;
  }

  // Sort shallow copy newest-first by analyzedAt
  const sorted = [...snapshots].sort((a, b) => {
    const timeA = a.analyzedAt ? new Date(a.analyzedAt).getTime() : 0;
    const timeB = b.analyzedAt ? new Date(b.analyzedAt).getTime() : 0;
    return timeB - timeA;
  });

  // Deduplicate by reporterId (keep only the latest snapshot per reporter)
  const seenReporters = new Set();
  const deduped = [];
  for (const snap of sorted) {
    if (snap.reporterId) {
      if (seenReporters.has(snap.reporterId)) continue;
      seenReporters.add(snap.reporterId);
    }
    deduped.push(snap);
    if (deduped.length >= MAX_WINDOW) break;
  }

  const cookieCount = median(deduped.map((s) => s.cookieCount));
  const trackerCount = median(deduped.map((s) => s.trackerCount));
  const httpsEnabled = majorityBoolean(deduped.map((s) => s.httpsEnabled));

  const securityHeaders = {};
  for (const key of HEADER_KEYS) {
    securityHeaders[key] = majorityHeader(
      deduped.map((s) => (s.securityHeaders ? s.securityHeaders[key] : undefined))
    );
  }

  // Majority vote for suspiciousSignals: keep signals present in > half of snapshots
  const signalCounts = new Map();
  for (const snap of deduped) {
    if (!Array.isArray(snap.suspiciousSignals)) continue;
    const uniqueInSnap = new Set(snap.suspiciousSignals);
    for (const sig of uniqueInSnap) {
      signalCounts.set(sig, (signalCounts.get(sig) || 0) + 1);
    }
  }
  const suspiciousSignals = [];
  for (const [sig, count] of signalCounts.entries()) {
    if (count > deduped.length / 2) {
      suspiciousSignals.push(sig);
    }
  }

  return {
    httpsEnabled,
    cookieCount,
    trackerCount,
    securityHeaders,
    suspiciousSignals,
    sampleSize: deduped.length,
  };
}

module.exports = {
  aggregateSnapshots,
  median,
  majorityBoolean,
  majorityHeader,
  MAX_WINDOW,
  HEADER_KEYS,
};
