/**
 * riskEngine.test.js — Unit tests for the risk scoring engine.
 *
 * These tests verify that the scoring formula behaves predictably
 * for known input combinations.
 *
 * Run: cd backend && npm test
 */

const { calculateRisk, getRiskLevel } = require('../src/services/riskEngine');

describe('getRiskLevel', () => {
  test('returns LOW for score 80+', () => {
    expect(getRiskLevel(80)).toBe('LOW');
    expect(getRiskLevel(100)).toBe('LOW');
    expect(getRiskLevel(95)).toBe('LOW');
  });

  test('returns MODERATE for score 60-79', () => {
    expect(getRiskLevel(60)).toBe('MODERATE');
    expect(getRiskLevel(75)).toBe('MODERATE');
    expect(getRiskLevel(79)).toBe('MODERATE');
  });

  test('returns HIGH for score 40-59', () => {
    expect(getRiskLevel(40)).toBe('HIGH');
    expect(getRiskLevel(55)).toBe('HIGH');
    expect(getRiskLevel(59)).toBe('HIGH');
  });

  test('returns CRITICAL for score below 40', () => {
    expect(getRiskLevel(0)).toBe('CRITICAL');
    expect(getRiskLevel(20)).toBe('CRITICAL');
    expect(getRiskLevel(39)).toBe('CRITICAL');
  });
});

describe('calculateRisk — Blacklisted site', () => {
  test('blacklisted site always returns score 0 and CRITICAL', () => {
    const result = calculateRisk({
      httpsEnabled: true,
      isBlacklisted: true,
      communityRating: 5,
      totalReports: 0,
    });

    expect(result.privacyScore).toBe(0);
    expect(result.riskScore).toBe(100);
    expect(result.riskLevel).toBe('CRITICAL');
    expect(result.criticalSignals).toContain(
      'This website has been blacklisted by administrators.'
    );
  });
});

describe('calculateRisk — HTTPS scoring', () => {
  test('HTTPS enabled adds to score', () => {
    const withHttps    = calculateRisk({ httpsEnabled: true,  communityRating: null, totalReports: 0 });
    const withoutHttps = calculateRisk({ httpsEnabled: false, communityRating: null, totalReports: 0 });

    expect(withHttps.privacyScore).toBeGreaterThan(withoutHttps.privacyScore);
  });

  test('HTTPS enabled produces a positive signal', () => {
    const result = calculateRisk({ httpsEnabled: true, communityRating: null, totalReports: 0 });
    expect(result.positiveSignals.some(s => s.includes('HTTPS'))).toBe(true);
  });

  test('No HTTPS produces a critical signal', () => {
    const result = calculateRisk({ httpsEnabled: false, communityRating: null, totalReports: 0 });
    expect(result.criticalSignals.some(s => s.includes('HTTPS'))).toBe(true);
  });
});

describe('calculateRisk — Tracker scoring', () => {
  test('more trackers produce a lower score', () => {
    const few  = calculateRisk({ httpsEnabled: true, trackerCount: 1,  communityRating: null, totalReports: 0 });
    const many = calculateRisk({ httpsEnabled: true, trackerCount: 10, communityRating: null, totalReports: 0 });
    expect(few.privacyScore).toBeGreaterThan(many.privacyScore);
  });

  test('7+ trackers produce a critical signal', () => {
    const result = calculateRisk({ httpsEnabled: true, trackerCount: 8, communityRating: null, totalReports: 0 });
    expect(result.criticalSignals.some(s => s.includes('tracker'))).toBe(true);
  });

  test('tracker deduction is capped at 28 points', () => {
    const manyTrackers = calculateRisk({ httpsEnabled: true, trackerCount: 100, communityRating: null, totalReports: 0 });
    const fewTrackers  = calculateRisk({ httpsEnabled: true, trackerCount: 7,   communityRating: null, totalReports: 0 });
    // Both should have same deduction since cap is at 28 (7 trackers × 4)
    expect(manyTrackers.privacyScore).toBe(fewTrackers.privacyScore);
  });
});

describe('calculateRisk — Community rating', () => {
  test('high community rating (>=4) adds to score', () => {
    const good = calculateRisk({ httpsEnabled: true, communityRating: 4.5, totalReports: 0 });
    const none = calculateRisk({ httpsEnabled: true, communityRating: null, totalReports: 0 });
    expect(good.privacyScore).toBeGreaterThan(none.privacyScore);
  });

  test('very low community rating (<2) reduces score significantly', () => {
    const bad  = calculateRisk({ httpsEnabled: true, communityRating: 1.0, totalReports: 0 });
    const good = calculateRisk({ httpsEnabled: true, communityRating: 4.5, totalReports: 0 });
    expect(bad.privacyScore).toBeLessThan(good.privacyScore);
  });
});

describe('calculateRisk — Reports', () => {
  test('more reports reduce the score', () => {
    const none = calculateRisk({ httpsEnabled: true, communityRating: null, totalReports: 0 });
    const some = calculateRisk({ httpsEnabled: true, communityRating: null, totalReports: 3 });
    expect(some.privacyScore).toBeLessThan(none.privacyScore);
  });

  test('3+ reports produce a critical signal', () => {
    const result = calculateRisk({ httpsEnabled: true, communityRating: null, totalReports: 5 });
    expect(result.criticalSignals.some(s => s.includes('reports'))).toBe(true);
  });
});

describe('calculateRisk — Score bounds', () => {
  test('score is always between 0 and 100', () => {
    // Worst case scenario
    const worst = calculateRisk({
      httpsEnabled: false,
      trackerCount: 100,
      cookieCount: 100,
      communityRating: 1,
      totalReports: 100,
      suspiciousSignals: ['bad1', 'bad2', 'bad3', 'bad4', 'bad5'],
    });
    expect(worst.privacyScore).toBeGreaterThanOrEqual(0);
    expect(worst.privacyScore).toBeLessThanOrEqual(100);

    // Best case scenario
    const best = calculateRisk({
      httpsEnabled: true,
      trackerCount: 0,
      cookieCount: 0,
      communityRating: 5,
      totalReports: 0,
      suspiciousSignals: [],
      securityHeaders: {
        csp: 'present', hsts: 'present', xFrameOptions: 'present', referrerPolicy: 'present',
      },
    });
    expect(best.privacyScore).toBeGreaterThanOrEqual(0);
    expect(best.privacyScore).toBeLessThanOrEqual(100);
  });

  test('riskScore is always 100 - privacyScore', () => {
    const result = calculateRisk({ httpsEnabled: true, communityRating: 3, totalReports: 2 });
    expect(result.riskScore).toBe(100 - result.privacyScore);
  });
});
