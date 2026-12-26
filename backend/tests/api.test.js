/**
 * api.test.js — End-to-end API tests using Supertest + mongodb-memory-server.
 */

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const User = require('../src/models/User');
const Website = require('../src/models/Website');
const Review = require('../src/models/Review');
const Report = require('../src/models/Report');
const WebsiteAnalysis = require('../src/models/WebsiteAnalysis');
const cache = require('../src/services/analysisCache');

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
  await Promise.all([
    User.deleteMany({}),
    Website.deleteMany({}),
    Review.deleteMany({}),
    Report.deleteMany({}),
    WebsiteAnalysis.deleteMany({}),
  ]);
  cache.invalidate('median-test.example');
  cache.invalidate('dedup-test.example');
  cache.invalidate('reviewed.example');
  cache.invalidate('reported.example');
  cache.invalidate('blacklisted.example');
});

async function createUserAndToken({ name, email, password, role = 'USER' }) {
  const passwordHash = await User.hashPassword(password);
  const user = await User.create({ name, email, passwordHash, role });
  const token = jwt.sign(
    { userId: user._id, email: user.email, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '1d' }
  );
  return { user, token };
}

describe('Auth & JWT', () => {
  test('register succeeds, duplicate email gives 409, weak password gives 400', async () => {
    const ok = await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password1',
    });
    expect(ok.status).toBe(201);
    expect(ok.body.data.token).toBeTruthy();

    const dup = await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password1',
    });
    expect(dup.status).toBe(409);

    const weak = await request(app).post('/api/auth/register').send({
      name: 'Bob',
      email: 'bob@example.com',
      password: 'short',
    });
    expect(weak.status).toBe(400);
  });

  test('login succeeds and bad credentials give 401', async () => {
    await createUserAndToken({
      name: 'Carol',
      email: 'carol@example.com',
      password: 'Password1',
    });

    const bad = await request(app).post('/api/auth/login').send({
      email: 'carol@example.com',
      password: 'WrongPassword1',
    });
    expect(bad.status).toBe(401);

    const good = await request(app).post('/api/auth/login').send({
      email: 'carol@example.com',
      password: 'Password1',
    });
    expect(good.status).toBe(200);
    expect(good.body.data.token).toBeTruthy();
  });

  test('missing token gives 401 and invalid token gives 401', async () => {
    const missing = await request(app).get('/api/auth/me');
    expect(missing.status).toBe(401);

    const invalid = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not.a.real.jwt');
    expect(invalid.status).toBe(401);
  });
});

describe('Admin RBAC', () => {
  test('normal user gets 403 on every /api/admin/* route; admin gets 200', async () => {
    const { token: userToken } = await createUserAndToken({
      name: 'Normal User',
      email: 'user@example.com',
      password: 'Password1',
      role: 'USER',
    });
    const { token: adminToken } = await createUserAndToken({
      name: 'Admin User',
      email: 'admin@example.com',
      password: 'Password1',
      role: 'ADMIN',
    });

    const fakeId = new mongoose.Types.ObjectId().toString();
    const adminRoutes = [
      ['get', '/api/admin/statistics'],
      ['get', '/api/admin/reports'],
      ['patch', `/api/admin/reports/${fakeId}`],
      ['delete', `/api/admin/reports/${fakeId}`],
      ['get', '/api/admin/reviews'],
      ['delete', `/api/admin/reviews/${fakeId}`],
      ['get', '/api/admin/websites'],
      ['patch', `/api/admin/websites/${fakeId}`],
      ['get', '/api/admin/insights'],
    ];

    for (const [method, path] of adminRoutes) {
      const res = await request(app)[method](path)
        .set('Authorization', `Bearer ${userToken}`);
      expect(res.status).toBe(403);
    }

    const okRoutes = [
      '/api/admin/statistics',
      '/api/admin/reports',
      '/api/admin/reviews',
      '/api/admin/websites',
      '/api/admin/insights',
    ];
    for (const path of okRoutes) {
      const res = await request(app)
        .get(path)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
    }
  });
});

describe('Reports & Reviews', () => {
  test('report submit succeeds, duplicate gives 409, invalid reason gives 400', async () => {
    const { token } = await createUserAndToken({
      name: 'Reporter',
      email: 'reporter@example.com',
      password: 'Password1',
    });

    const invalid = await request(app)
      .post('/api/websites/reported.example/reports')
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'NOT_A_REASON' });
    expect(invalid.status).toBe(400);

    const ok = await request(app)
      .post('/api/websites/reported.example/reports')
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'PHISHING', description: 'Fake login form detected.' });
    expect(ok.status).toBe(201);

    const dup = await request(app)
      .post('/api/websites/reported.example/reports')
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'SCAM' });
    expect(dup.status).toBe(409);
  });

  test('review submit updates website average communityRating', async () => {
    const u1 = await createUserAndToken({
      name: 'Reviewer One',
      email: 'rev1@example.com',
      password: 'Password1',
    });
    const u2 = await createUserAndToken({
      name: 'Reviewer Two',
      email: 'rev2@example.com',
      password: 'Password1',
    });

    const r1 = await request(app)
      .post('/api/websites/reviewed.example/reviews')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ rating: 5, comment: 'Very clean and transparent privacy policy.' });
    expect(r1.status).toBe(201);

    const r2 = await request(app)
      .post('/api/websites/reviewed.example/reviews')
      .set('Authorization', `Bearer ${u2.token}`)
      .send({ rating: 3, comment: 'Average privacy posture with a few trackers.' });
    expect(r2.status).toBe(201);

    cache.invalidate('reviewed.example');
    const site = await request(app).get('/api/websites/reviewed.example');
    expect(site.status).toBe(200);
    expect(site.body.data.communityRating).toBe(4);
    expect(site.body.data.totalReviews).toBe(2);
  });
});

describe('POST /api/analyze end-to-end (hostname-only & aggregation)', () => {
  test('two different reporterIds produce a median', async () => {
    const base = {
      hostname: 'median-test.example',
      httpsEnabled: true,
      trackerCategories: {},
      securityHeaders: { csp: 'unknown', hsts: 'unknown' },
      suspiciousSignals: [],
    };

    const r1 = await request(app).post('/api/analyze').send({
      ...base,
      cookieCount: 4,
      trackerCount: 1,
      reporterId: 'reporter-a',
    });
    expect(r1.status).toBe(201);

    const r2 = await request(app).post('/api/analyze').send({
      ...base,
      cookieCount: 10,
      trackerCount: 5,
      reporterId: 'reporter-b',
    });
    expect(r2.status).toBe(201);

    const site = await Website.findOne({ domain: 'median-test.example' });
    expect(site.cookieCount).toBe(7); // median(4, 10)
    expect(site.trackerCount).toBe(3); // median(1, 5)
  });

  test('same reporterId counts only once (latest snapshot)', async () => {
    const base = {
      hostname: 'dedup-test.example',
      httpsEnabled: true,
      trackerCategories: {},
      securityHeaders: { csp: 'unknown' },
      suspiciousSignals: [],
    };

    // Attacker submits 4 poisoned snapshots with same reporterId
    for (let i = 0; i < 4; i++) {
      await request(app).post('/api/analyze').send({
        ...base,
        cookieCount: 200 + i,
        trackerCount: 50,
        reporterId: 'same-attacker',
      });
    }

    // Two honest reporters submit low counts
    await request(app).post('/api/analyze').send({
      ...base,
      cookieCount: 2,
      trackerCount: 0,
      reporterId: 'honest-1',
    });
    await request(app).post('/api/analyze').send({
      ...base,
      cookieCount: 4,
      trackerCount: 1,
      reporterId: 'honest-2',
    });

    const site = await Website.findOne({ domain: 'dedup-test.example' });
    // Deduped set: [203, 2, 4] -> median = 4; trackers [50, 0, 1] -> median = 1
    expect(site.cookieCount).toBe(4);
    expect(site.trackerCount).toBe(1);
  });

  test('rejects invalid payload with 400', async () => {
    const res = await request(app).post('/api/analyze').send({
      hostname: 'https://bad.example/path',
      httpsEnabled: 'yes',
    });
    expect(res.status).toBe(400);
  });

  test('blacklisted site returns blacklisted risk result', async () => {
    await Website.create({
      domain: 'blacklisted.example',
      isBlacklisted: true,
      blacklistReason: 'Confirmed phishing campaign',
    });

    const res = await request(app).post('/api/analyze').send({
      hostname: 'blacklisted.example',
      httpsEnabled: true,
      cookieCount: 0,
      trackerCount: 0,
      securityHeaders: { csp: 'present' },
      suspiciousSignals: [],
    });

    expect(res.status).toBe(201);
    expect(res.body.data.isBlacklisted).toBe(true);
    expect(res.body.data.privacyScore).toBe(0);
    expect(res.body.data.riskScore).toBe(100);
    expect(res.body.data.riskLevel).toBe('CRITICAL');
  });
});
