/**
 * cors.test.js — Verifies CORS behavior across development and production modes.
 * Uses jest.resetModules() with explicit process.env values (never reads a real .env).
 */

const request = require('supertest');

function loadAppWithEnv({ nodeEnv, clientOrigin }) {
  jest.resetModules();
  process.env.NODE_ENV = nodeEnv;
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/privacy-analyzer-test';
  process.env.JWT_SECRET = 'test-only-jwt-secret-not-for-production-0123456789abcdef';
  process.env.JWT_EXPIRES_IN = '1d';
  if (clientOrigin === undefined) {
    delete process.env.CLIENT_ORIGIN;
  } else {
    process.env.CLIENT_ORIGIN = clientOrigin;
  }
  return require('../app');
}

describe('CORS policy', () => {
  test('production: allows Origin matching configured CLIENT_ORIGIN', async () => {
    const extOrigin = 'chrome-extension://abcdefghijklmnop';
    const app = loadAppWithEnv({ nodeEnv: 'production', clientOrigin: extOrigin });

    const res = await request(app)
      .get('/api/health')
      .set('Origin', extOrigin);

    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(extOrigin);
  });

  test('production: rejects unknown Origin', async () => {
    const app = loadAppWithEnv({
      nodeEnv: 'production',
      clientOrigin: 'chrome-extension://abcdefghijklmnop',
    });

    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('production: rejects any browser Origin when CLIENT_ORIGIN is *', async () => {
    const app = loadAppWithEnv({ nodeEnv: 'production', clientOrigin: '*' });

    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://some-site.example.com');

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('production: rejects any browser Origin when CLIENT_ORIGIN is unset', async () => {
    const app = loadAppWithEnv({ nodeEnv: 'production', clientOrigin: undefined });

    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://some-site.example.com');

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('production: allows non-browser requests with no Origin header', async () => {
    const app = loadAppWithEnv({
      nodeEnv: 'production',
      clientOrigin: 'chrome-extension://abcdefghijklmnop',
    });

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  test('development: allows browser Origin when CLIENT_ORIGIN is *', async () => {
    const app = loadAppWithEnv({ nodeEnv: 'development', clientOrigin: '*' });
    const origin = 'chrome-extension://devextensionid';

    const res = await request(app)
      .get('/api/health')
      .set('Origin', origin);

    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(origin);
  });
});
