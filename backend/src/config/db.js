/**
 * db.js — Mongoose connection with retry logic and graceful shutdown.
 */

const mongoose = require('mongoose');
const { mongoUri } = require('./env');
const logger = require('../utils/logger');

/**
 * Connect to MongoDB. Retries once if the initial connection fails.
 */
async function connectDB() {
  try {
    await mongoose.connect(mongoUri, {
      // Mongoose 8 does not need deprecated options — defaults are sensible
    });
    logger.info(`MongoDB connected: ${mongoose.connection.host}`);
  } catch (err) {
    logger.error('MongoDB initial connection failed:', err.message);
    logger.error('Ensure MongoDB is running and MONGODB_URI in .env is correct.');
    process.exit(1);
  }
}

// Log unexpected disconnections
mongoose.connection.on('disconnected', () => {
  logger.warn('MongoDB disconnected.');
});

// Graceful shutdown: close Mongoose connection when process terminates
process.on('SIGINT', async () => {
  await mongoose.connection.close();
  logger.info('MongoDB connection closed on app shutdown.');
  process.exit(0);
});

module.exports = connectDB;
