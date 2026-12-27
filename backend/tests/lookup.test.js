/**
 * lookup.test.js — Tests for POST /api/websites/lookup (validation, max 20, unknown omitted).
 */

const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const Website = require('../src/models/Website');

let mongoServer;

jest.setTimeout(30000);

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

afterEach(async () => {
  await Website.deleteMany({});
});

describe('POST /api/websites/lookup', () => {
  test('returns only known records with minimal fields and omits unknown domains', async () => {
    await Website.create({
      domain: 'known.example',
      riskLevel: 'LOW',
      privacyScore: 88,
      communityRating: 4.5,
      cookieCount: 2,
      trackerCount: 0,
    });
    await Website.create({
      domain: 'risky.example',
      riskLevel: 'HIGH',
      privacyScore: 45,
      communityRating: null,
    });

    const res = await request(app)
      .post('/api/websites/lookup')
      .send({ domains: ['www.Known.Example', 'risky.example', 'unknown.example'] });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.results).toEqual({
      'known.example': {
        riskLevel: 'LOW',
        privacyScore: 88,
        communityRating: 4.5,
      },
      'risky.example': {
        riskLevel: 'HIGH',
        privacyScore: 45,
        communityRating: null,
      },
    });
    expect(res.body.data.results['unknown.example']).toBeUndefined();
  });

  test('rejects missing, non-array, or empty domains', async () => {
    const rMissing = await request(app).post('/api/websites/lookup').send({});
    expect(rMissing.status).toBe(400);

    const rNotArr = await request(app).post('/api/websites/lookup').send({ domains: 'example.com' });
    expect(rNotArr.status).toBe(400);

    const rEmpty = await request(app).post('/api/websites/lookup').send({ domains: [] });
    expect(rEmpty.status).toBe(400);
  });

  test('rejects more than 20 domains', async () => {
    const domains = Array.from({ length: 21 }, (_, i) => `site${i}.example`);
    const res = await request(app).post('/api/websites/lookup').send({ domains });
    expect(res.status).toBe(400);
    expect(Array.isArray(res.body.errors)).toBe(true);
  });

  test('rejects domains containing protocol, path, or query string', async () => {
    const rProto = await request(app)
      .post('/api/websites/lookup')
      .send({ domains: ['https://example.com'] });
    expect(rProto.status).toBe(400);

    const rPath = await request(app)
      .post('/api/websites/lookup')
      .send({ domains: ['example.com/secret'] });
    expect(rPath.status).toBe(400);

    const rQuery = await request(app)
      .post('/api/websites/lookup')
      .send({ domains: ['example.com?token=1'] });
    expect(rQuery.status).toBe(400);
  });

  test('keeps GET /api/websites/:domain working', async () => {
    await Website.create({
      domain: 'single.example',
      riskLevel: 'MODERATE',
      privacyScore: 70,
      communityRating: null,
    });

    const res = await request(app).get('/api/websites/single.example');
    expect(res.status).toBe(200);
    expect(res.body.data.domain).toBe('single.example');
    expect(res.body.data.privacyScore).toBe(70);
  });
});
