/**
 * analyze.validation.test.js — Tests for POST /api/analyze validator and analyzeLimiter.
 */

const express = require('express');
const request = require('supertest');
const { validationResult } = require('express-validator');
const { analyzeRules } = require('../src/validators/analyze');
const { analyzeLimiter } = require('../src/middleware/rateLimiter');

function buildValidationApp() {
  const app = express();
  app.use(express.json({ limit: '10kb' }));
  app.post('/api/analyze', analyzeRules, (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed.',
        errors: errors.array().map((e) => e.msg),
      });
    }
    return res.status(200).json({ success: true });
  });
  return app;
}

function buildLimiterApp() {
  const app = express();
  app.use(express.json());
  app.post('/api/analyze', analyzeLimiter, (req, res) => {
    return res.status(200).json({ success: true });
  });
  return app;
}

const VALID_PAYLOAD = {
  url: 'https://example.com/page',
  httpsEnabled: true,
  cookieCount: 5,
  trackerCount: 2,
  trackerCategories: { analytics: 1, advertising: 1 },
  securityHeaders: {
    csp: 'unknown',
    hsts: 'unknown',
    xContentTypeOptions: 'unknown',
    xFrameOptions: 'unknown',
    referrerPolicy: 'unknown',
    permissionsPolicy: 'unknown',
  },
  suspiciousSignals: ['Unusually long domain name'],
};

describe('POST /api/analyze validator', () => {
  const app = buildValidationApp();

  test('accepts a valid payload', async () => {
    const res = await request(app).post('/api/analyze').send(VALID_PAYLOAD);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  test('accepts a valid hostname-only payload', async () => {
    const { url, ...rest } = VALID_PAYLOAD;
    const res = await request(app)
      .post('/api/analyze')
      .send({ ...rest, hostname: 'example.com' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  test('rejects hostname with protocol, path, or query string', async () => {
    const { url, ...rest } = VALID_PAYLOAD;
    const res = await request(app)
      .post('/api/analyze')
      .send({ ...rest, hostname: 'https://example.com/secret?token=abc' });
    expect(res.status).toBe(400);
  });

  test('rejects payload missing both hostname and url', async () => {
    const missing = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, url: undefined });
    expect(missing.status).toBe(400);
    expect(Array.isArray(missing.body.errors)).toBe(true);

    const badProto = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, url: 'javascript:alert(1)' });
    expect(badProto.status).toBe(400);
  });

  test('rejects url longer than 2048 chars', async () => {
    const longUrl = `https://example.com/${'a'.repeat(2050)}`;
    const res = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, url: longUrl });
    expect(res.status).toBe(400);
  });

  test('rejects non-boolean httpsEnabled', async () => {
    const res = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, httpsEnabled: 'true' });
    expect(res.status).toBe(400);
  });

  test('rejects out-of-range cookieCount and trackerCount', async () => {
    const highCookies = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, cookieCount: 501 });
    expect(highCookies.status).toBe(400);

    const negCookies = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, cookieCount: -1 });
    expect(negCookies.status).toBe(400);

    const highTrackers = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, trackerCount: 101 });
    expect(highTrackers.status).toBe(400);

    const strCount = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, trackerCount: '5' });
    expect(strCount.status).toBe(400);
  });

  test('rejects invalid trackerCategories', async () => {
    const tooManyKeys = {};
    for (let i = 0; i < 21; i++) tooManyKeys[`cat${i}`] = 1;

    const r1 = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, trackerCategories: tooManyKeys });
    expect(r1.status).toBe(400);

    const r2 = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, trackerCategories: { analytics: 'many' } });
    expect(r2.status).toBe(400);

    const r3 = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, trackerCategories: ['analytics'] });
    expect(r3.status).toBe(400);
  });

  test('rejects invalid securityHeaders (bad enum, boolean, or >10 keys)', async () => {
    const rBool = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, securityHeaders: { csp: true } });
    expect(rBool.status).toBe(400);

    const rBadStr = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, securityHeaders: { csp: 'enabled' } });
    expect(rBadStr.status).toBe(400);

    const tooManyHeaders = {};
    for (let i = 0; i < 11; i++) tooManyHeaders[`h${i}`] = 'unknown';
    const rTooMany = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, securityHeaders: tooManyHeaders });
    expect(rTooMany.status).toBe(400);
  });

  test('rejects invalid suspiciousSignals (>10 items, >200 chars, or non-string)', async () => {
    const rTooMany = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, suspiciousSignals: Array(11).fill('sig') });
    expect(rTooMany.status).toBe(400);

    const rTooLong = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, suspiciousSignals: ['x'.repeat(201)] });
    expect(rTooLong.status).toBe(400);

    const rNonStr = await request(app)
      .post('/api/analyze')
      .send({ ...VALID_PAYLOAD, suspiciousSignals: [123] });
    expect(rNonStr.status).toBe(400);
  });
});

describe('analyzeLimiter', () => {
  test('allows 30 requests and returns 429 on the 31st request', async () => {
    const app = buildLimiterApp();
    let lastStatus;

    for (let i = 0; i < 30; i++) {
      const res = await request(app).post('/api/analyze').send({});
      lastStatus = res.status;
      expect(res.status).toBe(200);
    }
    expect(lastStatus).toBe(200);

    const blocked = await request(app).post('/api/analyze').send({});
    expect(blocked.status).toBe(429);
    expect(blocked.body.success).toBe(false);
  });
});
