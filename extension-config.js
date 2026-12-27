/**
 * extension-config.js — Single source of truth for the backend URL.
 *
 * HOW TO SWITCH BETWEEN LOCAL AND PRODUCTION:
 *
 *   Local development:
 *     API_BASE = 'http://localhost:3000/api'
 *
 *   After deploying to Render:
 *     API_BASE = 'https://YOUR-APP-NAME.onrender.com/api'
 *
 * After changing this file, reload the extension in chrome://extensions/
 */

// ⬇️  Change this one URL when deploying to production
const EXTENSION_CONFIG = {
  API_BASE: 'https://security-analyzer-api-jti9.onrender.com/api',
};
