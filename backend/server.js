/**
 * server.js — Entry point. Connects to MongoDB then starts the HTTP server.
 *
 * This file is intentionally minimal.
 * Application logic lives in app.js; database config lives in src/config/db.js.
 */

// Load and validate environment variables first
require('./src/config/env');

const app = require('./app');
const connectDB = require('./src/config/db');
const { port } = require('./src/config/env');
const logger = require('./src/utils/logger');

async function start() {
  // Connect to MongoDB before accepting HTTP traffic
  await connectDB();

  app.listen(port, () => {
    logger.info(`Server running on http://localhost:${port}`);
    logger.info(`Environment: ${process.env.NODE_ENV || 'development'}`);
    logger.info(`Health check: http://localhost:${port}/api/health`);
  });
}

start();
