/**
 * apiClient.js — Centralized API configuration for the Chrome Extension.
 *
 * WHY THIS FILE EXISTS:
 *   Previously, "http://localhost:3000" was hard-coded in 16+ places.
 *   If you ever change the port or deploy to a real server, you now only
 *   need to update ONE file.
 *
 * HOW TO USE:
 *   const { API_BASE, apiFetch } = window.ApiClient;  (in popup/admin)
 *   OR: import from this file in service worker context.
 */

const API_BASE = (typeof EXTENSION_CONFIG !== 'undefined')
  ? EXTENSION_CONFIG.API_BASE
  : 'https://security-analyzer-api-jti9.onrender.com/api';

/**
 * Wrapper around fetch() that:
 *   - Prepends the API base URL
 *   - Attaches the JWT from localStorage (if present)
 *   - Sets Content-Type: application/json for POST/PUT/PATCH
 *   - Returns the parsed JSON response
 *   - Throws a descriptive error if the request fails or returns an error status
 *
 * @param {string} path     - API path relative to API_BASE (e.g. '/auth/login')
 * @param {object} [options] - Fetch options (method, body, etc.)
 * @returns {Promise<object>} Parsed JSON response body
 */
async function apiFetch(path, options = {}) {
  const url = `${API_BASE}${path}`;
  const token = localStorage.getItem('pa_token');

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(url, {
    ...options,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const data = await response.json();

  if (!response.ok) {
    // Throw an error with the server's message so UI can display it
    throw Object.assign(new Error(data.message || 'API request failed'), {
      status: response.status,
      data,
    });
  }

  return data;
}

// Export for use in extension pages (popup, admin) via script tag
window.ApiClient = { API_BASE, apiFetch };
