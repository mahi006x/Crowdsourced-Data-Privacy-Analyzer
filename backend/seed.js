/**
 * seed.js — Create the first admin user from environment variables.
 *
 * Run this ONCE after setting up the database:
 *   node seed.js
 *
 * Admin credentials are read from .env:
 *   SEED_ADMIN_NAME
 *   SEED_ADMIN_EMAIL
 *   SEED_ADMIN_PASSWORD
 *
 * If the email already exists, the script skips creation safely.
 */

require('./src/config/env');
const connectDB = require('./src/config/db');
const User = require('./src/models/User');
const logger = require('./src/utils/logger');
const mongoose = require('mongoose');

async function seed() {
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

seed().catch((err) => {
  logger.error('Seed error:', err);
  process.exit(1);
});
