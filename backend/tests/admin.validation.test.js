/**
 * admin.validation.test.js — Validation and RBAC tests for admin PATCH routes.
 */

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const User = require('../src/models/User');
const Website = require('../src/models/Website');
const Report = require('../src/models/Report');

let mongoServer;
let adminToken;
let userToken;
let reportDoc;
let websiteDoc;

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

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Website.deleteMany({}),
    Report.deleteMany({}),
  ]);

  const hash = await User.hashPassword('Password1');
  const admin = await User.create({
    name: 'Admin User',
    email: 'admin@example.com',
    passwordHash: hash,
    role: 'ADMIN',
  });
  const normalUser = await User.create({
    name: 'Normal User',
    email: 'user@example.com',
    passwordHash: hash,
    role: 'USER',
  });

  adminToken = jwt.sign(
    { userId: admin._id, email: admin.email, role: admin.role },
    process.env.JWT_SECRET,
    { expiresIn: '1d' }
  );
  userToken = jwt.sign(
    { userId: normalUser._id, email: normalUser.email, role: normalUser.role },
    process.env.JWT_SECRET,
    { expiresIn: '1d' }
  );

  websiteDoc = await Website.create({ domain: 'admin-patch.example' });
  reportDoc = await Report.create({
    websiteId: websiteDoc._id,
    userId: normalUser._id,
    reason: 'PHISHING',
    description: 'Looks suspicious.',
  });
});

describe('PATCH /api/admin/reports/:id', () => {
  test('non-admin gets 403', async () => {
    const res = await request(app)
      .patch(`/api/admin/reports/${reportDoc._id}`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ status: 'REVIEWED' });
    expect(res.status).toBe(403);
  });

  test('invalid ObjectId gives 400', async () => {
    const res = await request(app)
      .patch('/api/admin/reports/not-an-object-id')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'REVIEWED' });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(Array.isArray(res.body.errors)).toBe(true);
  });

  test('invalid status or unknown field gives 400', async () => {
    const badStatus = await request(app)
      .patch(`/api/admin/reports/${reportDoc._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'DELETED' });
    expect(badStatus.status).toBe(400);

    const unknownField = await request(app)
      .patch(`/api/admin/reports/${reportDoc._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'REVIEWED', extra: 'nope' });
    expect(unknownField.status).toBe(400);
  });

  test('valid request updates report and returns 200', async () => {
    const res = await request(app)
      .patch(`/api/admin/reports/${reportDoc._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'RESOLVED', adminNote: 'Reviewed and closed.' });
    expect(res.status).toBe(200);
    expect(res.body.data.report.status).toBe('RESOLVED');
    expect(res.body.data.report.adminNote).toBe('Reviewed and closed.');
  });
});

describe('PATCH /api/admin/websites/:id', () => {
  test('non-admin gets 403', async () => {
    const res = await request(app)
      .patch(`/api/admin/websites/${websiteDoc._id}`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ isBlacklisted: true });
    expect(res.status).toBe(403);
  });

  test('invalid ObjectId gives 400', async () => {
    const res = await request(app)
      .patch('/api/admin/websites/invalid-id')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isBlacklisted: true });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(Array.isArray(res.body.errors)).toBe(true);
  });

  test('invalid field type or unknown field gives 400', async () => {
    const badBool = await request(app)
      .patch(`/api/admin/websites/${websiteDoc._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isBlacklisted: 'yes' });
    expect(badBool.status).toBe(400);

    const unknownField = await request(app)
      .patch(`/api/admin/websites/${websiteDoc._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isRisky: true, hacked: true });
    expect(unknownField.status).toBe(400);
  });

  test('valid request updates website and returns 200', async () => {
    const res = await request(app)
      .patch(`/api/admin/websites/${websiteDoc._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        isBlacklisted: true,
        blacklistReason: 'Confirmed phishing site',
        isRisky: true,
        riskyReason: 'Credential harvesting',
      });
    expect(res.status).toBe(200);
    expect(res.body.data.website.isBlacklisted).toBe(true);
    expect(res.body.data.website.isRisky).toBe(true);
  });
});
