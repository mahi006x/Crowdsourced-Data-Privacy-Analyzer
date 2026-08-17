/**
 * analysisCache.js — Simple in-memory cache for website analysis results.
 *
 * WHY CACHE?
 *   The content script runs on every page load and sends analysis data.
 *   Without a cache, the backend would re-compute risk scores and re-query
 *   the database on every single page visit, even for the same website.
 *   The cache ensures repeated visits to the same domain are served instantly.
 *
 * CACHE STRATEGY:
 *   Time-To-Live (TTL): 1 hour
 *   If a cached entry is older than 1 hour, it is considered stale and
 *   the next request will trigger a fresh analysis + database write.
 *
 * NOTE:
 *   This is an in-memory cache. It is cleared on server restart.
 *   For a production deployment with multiple server instances,
 *   you would replace this with Redis.
 */

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

// Map<domain, { data: object, cachedAt: Date }>
const cache = new Map();

/**
 * Retrieve a cached analysis result for a domain.
 * Returns null if no entry exists or the entry has expired.
 * @param {string} domain
 * @returns {object|null}
 */
function get(domain) {
  const entry = cache.get(domain);
  if (!entry) return null;

  const ageMs = Date.now() - entry.cachedAt;
  if (ageMs > CACHE_TTL_MS) {
    cache.delete(domain); // Evict stale entry
    return null;
  }

  return entry.data;
}

/**
 * Store an analysis result in the cache.
 * @param {string} domain
 * @param {object} data
 */
function set(domain, data) {
  cache.set(domain, { data, cachedAt: Date.now() });
}

/**
 * Force-invalidate the cache for a domain.
 * Call this when an admin blacklists/updates a site so the next
 * request gets fresh data.
 * @param {string} domain
 */
function invalidate(domain) {
  cache.delete(domain);
}

/**
 * Return human-readable age of the cached entry.
 * @param {string} domain
 * @returns {string|null}
 */
function getCacheAge(domain) {
  const entry = cache.get(domain);
  if (!entry) return null;
  const ageMs = Date.now() - entry.cachedAt;
  const minutes = Math.floor(ageMs / 60000);
  return minutes === 0 ? 'just now' : `${minutes} minute(s) ago`;
}

module.exports = { get, set, invalidate, getCacheAge };
