/**
 * aggregate.test.js — Unit tests for snapshot aggregation logic.
 */

const {
  aggregateSnapshots,
  median,
  majorityBoolean,
  majorityHeader,
  MAX_WINDOW,
} = require('../src/services/aggregate');

describe('median', () => {
  test('returns 0 for empty array', () => {
    expect(median([])).toBe(0);
  });

  test('computes median for odd number of values', () => {
    expect(median([10, 2, 100])).toBe(10);
  });

  test('computes rounded median for even number of values', () => {
    expect(median([2, 4])).toBe(3);
    expect(median([1, 2, 3, 100])).toBe(3); // (2 + 3) / 2 = 2.5 -> 3
  });

  test('ignores non-numeric values', () => {
    expect(median([5, null, undefined, NaN, 15])).toBe(10);
  });
});

describe('majorityBoolean', () => {
  test('returns majority value', () => {
    expect(majorityBoolean([true, false, true])).toBe(true);
    expect(majorityBoolean([true, false, false])).toBe(false);
  });

  test('breaks ties using the most recent (first) value', () => {
    expect(majorityBoolean([true, false])).toBe(true);
    expect(majorityBoolean([false, true])).toBe(false);
  });

  test('returns false if no booleans are present', () => {
    expect(majorityBoolean([])).toBe(false);
    expect(majorityBoolean([null, undefined])).toBe(false);
  });
});

describe('majorityHeader', () => {
  test('treats unknown as no vote and returns unknown when no votes exist', () => {
    expect(majorityHeader(['unknown', 'unknown', undefined])).toBe('unknown');
    expect(majorityHeader([])).toBe('unknown');
  });

  test('counts majority only among present and missing', () => {
    expect(majorityHeader(['unknown', 'present', 'unknown', 'present', 'missing'])).toBe('present');
    expect(majorityHeader(['unknown', 'missing', 'missing', 'present'])).toBe('missing');
  });

  test('breaks ties using the most recent non-unknown vote', () => {
    expect(majorityHeader(['unknown', 'present', 'missing'])).toBe('present');
    expect(majorityHeader(['unknown', 'missing', 'present'])).toBe('missing');
  });
});

describe('aggregateSnapshots', () => {
  test('returns null for empty array', () => {
    expect(aggregateSnapshots([])).toBeNull();
  });

  test('works with fewer than 3 snapshots (1 and 2)', () => {
    const one = aggregateSnapshots([
      {
        reporterId: 'r1',
        analyzedAt: '2026-01-01T00:00:00Z',
        httpsEnabled: true,
        cookieCount: 5,
        trackerCount: 2,
        securityHeaders: { csp: 'unknown', hsts: 'present' },
        suspiciousSignals: ['Suspicious TLD (.xyz)'],
      },
    ]);
    expect(one.sampleSize).toBe(1);
    expect(one.httpsEnabled).toBe(true);
    expect(one.cookieCount).toBe(5);
    expect(one.trackerCount).toBe(2);
    expect(one.securityHeaders.csp).toBe('unknown');
    expect(one.securityHeaders.hsts).toBe('present');
    expect(one.suspiciousSignals).toEqual(['Suspicious TLD (.xyz)']);

    const two = aggregateSnapshots([
      {
        reporterId: 'r1',
        analyzedAt: '2026-01-01T00:00:00Z',
        httpsEnabled: true,
        cookieCount: 4,
        trackerCount: 2,
        securityHeaders: { csp: 'unknown' },
        suspiciousSignals: ['only-one-reporter'],
      },
      {
        reporterId: 'r2',
        analyzedAt: '2026-01-02T00:00:00Z',
        httpsEnabled: true,
        cookieCount: 10,
        trackerCount: 4,
        securityHeaders: { csp: 'unknown' },
        suspiciousSignals: [],
      },
    ]);
    expect(two.sampleSize).toBe(2);
    expect(two.cookieCount).toBe(7);
    expect(two.trackerCount).toBe(3);
    expect(two.suspiciousSignals).toEqual([]); // 1 of 2 is not a strict majority
  });

  test('caps a single reporter to only their latest snapshot', () => {
    const snapshots = [
      // Attacker submits 5 poisoned snapshots with same reporterId
      { reporterId: 'attacker', analyzedAt: '2026-01-01T01:00:00Z', httpsEnabled: false, cookieCount: 500, trackerCount: 100 },
      { reporterId: 'attacker', analyzedAt: '2026-01-01T02:00:00Z', httpsEnabled: false, cookieCount: 500, trackerCount: 100 },
      { reporterId: 'attacker', analyzedAt: '2026-01-01T03:00:00Z', httpsEnabled: false, cookieCount: 500, trackerCount: 100 },
      { reporterId: 'attacker', analyzedAt: '2026-01-01T04:00:00Z', httpsEnabled: false, cookieCount: 500, trackerCount: 100 },
      { reporterId: 'attacker', analyzedAt: '2026-01-01T05:00:00Z', httpsEnabled: false, cookieCount: 400, trackerCount: 99 },
      // Two honest reporters
      { reporterId: 'user-a', analyzedAt: '2026-01-01T06:00:00Z', httpsEnabled: true, cookieCount: 4, trackerCount: 1 },
      { reporterId: 'user-b', analyzedAt: '2026-01-01T07:00:00Z', httpsEnabled: true, cookieCount: 6, trackerCount: 2 },
    ];

    const result = aggregateSnapshots(snapshots);
    expect(result.sampleSize).toBe(3); // attacker counted once, user-a once, user-b once
    expect(result.httpsEnabled).toBe(true); // 2 true vs 1 false
    expect(result.cookieCount).toBe(6); // median of [4, 6, 400]
    expect(result.trackerCount).toBe(2); // median of [1, 2, 99]
  });

  test('limits aggregation window to the most recent 20 snapshots', () => {
    const snapshots = [];
    for (let i = 0; i < 30; i++) {
      snapshots.push({
        reporterId: `r-${i}`,
        analyzedAt: new Date(Date.UTC(2026, 0, i + 1)).toISOString(),
        httpsEnabled: true,
        // Oldest 10 have cookieCount 100; newest 20 have cookieCount 2
        cookieCount: i < 10 ? 100 : 2,
        trackerCount: i < 10 ? 50 : 1,
      });
    }

    const result = aggregateSnapshots(snapshots);
    expect(result.sampleSize).toBe(MAX_WINDOW);
    expect(result.cookieCount).toBe(2);
    expect(result.trackerCount).toBe(1);
  });

  test('computes majority headers while ignoring unknown values', () => {
    const result = aggregateSnapshots([
      {
        reporterId: 'r1',
        analyzedAt: '2026-01-01T00:00:00Z',
        httpsEnabled: true,
        securityHeaders: { csp: 'present', hsts: 'unknown', xFrameOptions: 'missing' },
      },
      {
        reporterId: 'r2',
        analyzedAt: '2026-01-02T00:00:00Z',
        httpsEnabled: true,
        securityHeaders: { csp: 'unknown', hsts: 'unknown', xFrameOptions: 'missing' },
      },
      {
        reporterId: 'r3',
        analyzedAt: '2026-01-03T00:00:00Z',
        httpsEnabled: true,
        securityHeaders: { csp: 'unknown', hsts: 'unknown', xFrameOptions: 'present' },
      },
    ]);

    expect(result.securityHeaders.csp).toBe('present'); // 1 present vs 0 missing
    expect(result.securityHeaders.hsts).toBe('unknown'); // 0 votes
    expect(result.securityHeaders.xFrameOptions).toBe('missing'); // 2 missing vs 1 present
  });
});
