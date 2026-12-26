/**
 * seed.js — Create the first admin user from environment variables.
 *
 * Run this ONCE after setting up the database:
 *   node seed.js
 *
 * Safety guard:
 *   Refuses to run against a non-local MONGODB_URI unless ALLOW_SEED=true.
 *
 * Admin credentials are read from environment:
 *   SEED_ADMIN_NAME
 *   SEED_ADMIN_EMAIL
 *   SEED_ADMIN_PASSWORD
 *
 * If the email already exists, the script skips creation safely.
 */

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * Determine whether a MongoDB connection URI points strictly to a local host.
 * Supports mongodb:// (including multi-host) and rejects mongodb+srv:// as non-local.
 * @param {string} mongoUri
 * @returns {boolean}
 */
function isLocalMongoUri(mongoUri) {
  if (!mongoUri || typeof mongoUri !== 'string') return false;
  if (mongoUri.startsWith('mongodb+srv://')) return false;
  if (!mongoUri.startsWith('mongodb://')) return false;

  const withoutScheme = mongoUri.slice('mongodb://'.length);
  const authorityPart = withoutScheme.split('/')[0];
  const hostsPart = authorityPart.includes('@')
    ? authorityPart.slice(authorityPart.lastIndexOf('@') + 1)
    : authorityPart;

  const hosts = hostsPart.split(',').filter(Boolean);
  if (hosts.length === 0) return false;

  return hosts.every((hostPort) => {
    const trimmed = hostPort.trim();
    if (trimmed.startsWith('[')) {
      const endBracket = trimmed.indexOf(']');
      if (endBracket === -1) return false;
      const ipv6Host = trimmed.slice(0, endBracket + 1).toLowerCase();
      return LOCAL_HOSTS.has(ipv6Host);
    }
    const host = trimmed.split(':')[0].toLowerCase();
    return LOCAL_HOSTS.has(host);
  });
}

/**
 * Throw if seeding targets a non-local database without ALLOW_SEED=true.
 * @param {string} mongoUri
 * @param {string|undefined} allowSeed
 */
function assertSafeSeedTarget(mongoUri, allowSeed) {
  if (isLocalMongoUri(mongoUri)) return;
  if (allowSeed === 'true') return;

  throw new Error(
    'Refusing to seed non-local MONGODB_URI. Set ALLOW_SEED=true to explicitly override.'
  );
}

async function seed() {
  require('./src/config/env');
  const connectDB = require('./src/config/db');
  const User = require('./src/models/User');
  const logger = require('./src/utils/logger');
  const mongoose = require('mongoose');

  assertSafeSeedTarget(process.env.MONGODB_URI, process.env.ALLOW_SEED);

  await connectDB();

  const { SEED_ADMIN_NAME, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD } = process.env;

  if (!SEED_ADMIN_NAME || !SEED_ADMIN_EMAIL || !SEED_ADMIN_PASSWORD) {
    logger.error('Seed failed: SEED_ADMIN_NAME, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD must be set in .env');
    process.exit(1);
  }

  const existing = await User.findOne({ email: SEED_ADMIN_EMAIL });
  if (existing) {
    logger.info(`Admin user already exists: ${SEED_ADMIN_EMAIL}`);
    await mongoose.connection.close();
    return;
  }

  const passwordHash = await User.hashPassword(SEED_ADMIN_PASSWORD);
  const admin = await User.create({
    name: SEED_ADMIN_NAME,
    email: SEED_ADMIN_EMAIL,
    passwordHash,
    role: 'ADMIN',
  });

  logger.info(`Admin user created: ${admin.email} (ID: ${admin._id})`);
  logger.info('You can now log in to the admin panel with these credentials.');

  await mongoose.connection.close();
}

if (require.main === module) {
  seed().catch((err) => {
    console.error(`[Seed] ${err.message}`);
    process.exit(1);
  });
}

module.exports = { isLocalMongoUri, assertSafeSeedTarget };
