/**
 * seedGuard.test.js — Verifies backend/seed.js refuses non-local hosts unless ALLOW_SEED=true.
 */

const { execFileSync } = require('child_process');
const path = require('path');
const { isLocalMongoUri, assertSafeSeedTarget } = require('../seed');

describe('seed.js safety guard', () => {
  test('allows local MongoDB hosts without ALLOW_SEED', () => {
    expect(isLocalMongoUri('mongodb://localhost:27017/privacy-analyzer')).toBe(true);
    expect(isLocalMongoUri('mongodb://127.0.0.1:27017/privacy-analyzer')).toBe(true);
    expect(isLocalMongoUri('mongodb://[::1]:27017/privacy-analyzer')).toBe(true);
    expect(() => assertSafeSeedTarget('mongodb://localhost:27017/test', undefined)).not.toThrow();
  });

  test('refuses non-local MongoDB URIs unless ALLOW_SEED=true', () => {
    const atlasUri = 'mongodb+srv://user:****@cluster0.example.mongodb.net/privacy-analyzer';
    const remoteUri = 'mongodb://prod-db.example.com:27017/privacy-analyzer';

    expect(isLocalMongoUri(atlasUri)).toBe(false);
    expect(isLocalMongoUri(remoteUri)).toBe(false);

    expect(() => assertSafeSeedTarget(atlasUri, undefined)).toThrow(/Refusing to seed non-local/);
    expect(() => assertSafeSeedTarget(remoteUri, 'false')).toThrow(/Refusing to seed non-local/);
    expect(() => assertSafeSeedTarget(atlasUri, 'true')).not.toThrow();
  });

  test('CLI exits non-zero when invoked with non-local MONGODB_URI and no ALLOW_SEED', () => {
    const seedPath = path.join(__dirname, '..', 'seed.js');
    let failed = false;
    let output = '';

    try {
      execFileSync(process.execPath, [seedPath], {
        env: {
          ...process.env,
          MONGODB_URI: 'mongodb+srv://user:****@cluster0.example.mongodb.net/privacy-analyzer',
          JWT_SECRET: 'test-only-jwt-secret-not-for-production-0123456789abcdef',
          ALLOW_SEED: '',
        },
        encoding: 'utf8',
        stdio: 'pipe',
      });
    } catch (err) {
      failed = err.status !== 0;
      output = `${err.stdout || ''}${err.stderr || ''}`;
    }

    expect(failed).toBe(true);
    expect(output).toMatch(/Refusing to seed non-local/);
  });
});
