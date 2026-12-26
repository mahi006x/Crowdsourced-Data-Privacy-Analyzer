/**
 * setupEnv.js — Test environment defaults so Jest never requires a real .env file.
 * dotenv does not overwrite variables that are already set on process.env.
 */

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/privacy-analyzer-test';
process.env.JWT_SECRET = 'test-only-jwt-secret-not-for-production-0123456789abcdef';
process.env.JWT_EXPIRES_IN = '1d';
process.env.CLIENT_ORIGIN = '*';
