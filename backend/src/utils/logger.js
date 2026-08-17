/**
 * logger.js — Structured logging with Winston.
 *
 * In development, logs are human-readable with colors.
 * In production, logs are JSON so they can be parsed by log aggregators.
 *
 * IMPORTANT: Never log passwords, JWT tokens, or sensitive user data.
 */

const { createLogger, format, transports } = require('winston');
const { nodeEnv } = require('../config/env');

const isDev = nodeEnv !== 'production';

const logger = createLogger({
  level: isDev ? 'debug' : 'info',
  format: isDev
    ? format.combine(
        format.colorize(),
        format.timestamp({ format: 'HH:mm:ss' }),
        format.printf(({ timestamp, level, message, ...meta }) => {
          const extra = Object.keys(meta).length ? ' ' + JSON.stringify(meta) : '';
          return `${timestamp} [${level}]: ${message}${extra}`;
        })
      )
    : format.combine(format.timestamp(), format.json()),
  transports: [new transports.Console()],
});

module.exports = logger;
