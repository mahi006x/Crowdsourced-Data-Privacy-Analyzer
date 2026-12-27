/**
 * background.js — Manifest V3 Service Worker.
 *
 * ROLE IN THE ARCHITECTURE:
 *   The service worker acts as the central message broker between the
 *   extension UI (popup, content script) and the backend API.
 *
 *   Content scripts and popup pages send messages to this worker.
 *   The worker makes the actual fetch() calls to the backend.
 *
 * WHY DO IT THIS WAY?
 *   Content scripts run inside web pages and making direct API calls from them
 *   can trigger CORS issues (the page's domain is not the API domain).
 *   The service worker has `host_permissions: ["<all_urls>"]`, so it can
 *   fetch from any origin without CORS restrictions.
 *
 * MESSAGE TYPES HANDLED:
 *   SUBMIT_ANALYSIS    — Receives analysis data from content.js → POSTs to /api/analyze
 *   GET_WEBSITE_STATUS — Fetches website risk info for link badge injection
 *   GET_TOKEN          — Returns the stored JWT for popup/admin use
 *   SET_TOKEN          — Stores the JWT after login
 *   CLEAR_TOKEN        — Clears the JWT on logout
 *
 * API URL:
 *   Loaded from extension-config.js via importScripts().
 *   To switch to production: update EXTENSION_CONFIG.API_BASE in that file.
 */

// Load the shared config (sets EXTENSION_CONFIG global)
importScripts('extension-config.js');

// API base URL — comes from extension-config.js
const API_BASE = EXTENSION_CONFIG.API_BASE;

// Simple in-memory cache for website statuses (cleared on service worker restart)
const websiteCache = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

// ─── Installation ─────────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(() => {
  console.log('[Privacy Analyzer] Extension installed/updated.');
  chrome.action.setBadgeText({ text: '' });
});

// ─── Message Handler ──────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Async handlers must return true to keep the message channel open
  handleMessage(message, sender)
    .then(sendResponse)
    .catch((err) => {
      console.error('[Privacy Analyzer] Message handler error:', err);
      sendResponse({ success: false, message: err.message });
    });

  return true; // Keep message channel open for async response
});

async function handleMessage(message, sender) {
  const { type, payload } = message;

  switch (type) {
    case 'SUBMIT_ANALYSIS':
      return await submitAnalysis(payload);

    case 'GET_WEBSITE_STATUS':
      return await getWebsiteStatus(payload.domain);

    case 'LOOKUP_WEBSITES':
      return await lookupWebsites(payload.domains);

    case 'SET_TOKEN':
      await chrome.storage.local.set({ pa_token: payload.token, pa_user: payload.user });
      return { success: true };

    case 'GET_TOKEN': {
      const data = await chrome.storage.local.get(['pa_token', 'pa_user']);
      return { success: true, token: data.pa_token || null, user: data.pa_user || null };
    }

    case 'CLEAR_TOKEN':
      await chrome.storage.local.remove(['pa_token', 'pa_user']);
      return { success: true };

    case 'GET_AUTO_ANALYZE': {
      const data = await chrome.storage.local.get('pa_auto_analyze');
      return { success: true, enabled: data.pa_auto_analyze !== false };
    }

    case 'SET_AUTO_ANALYZE':
      await chrome.storage.local.set({ pa_auto_analyze: Boolean(payload.enabled) });
      return { success: true, enabled: Boolean(payload.enabled) };

    default:
      return { success: false, message: `Unknown message type: ${type}` };
  }
}

async function isAutoAnalyzeEnabled() {
  const data = await chrome.storage.local.get('pa_auto_analyze');
  return data.pa_auto_analyze !== false;
}

// ─── API Helpers ──────────────────────────────────────────────────────────────

async function getStoredToken() {
  const data = await chrome.storage.local.get('pa_token');
  return data.pa_token || null;
}

async function apiFetch(path, options = {}) {
  const token = await getStoredToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const data = await response.json();

  if (!response.ok) {
    throw Object.assign(new Error(data.message || 'API error'), { status: response.status });
  }

  return data;
}

// ─── Anonymous Reporter ID ────────────────────────────────────────────────────

/**
 * Return a random anonymous reporter ID stored in chrome.storage.local.
 * Generated once; NOT linked to any user account or email.
 */
async function getOrCreateReporterId() {
  const data = await chrome.storage.local.get('pa_reporter_id');
  if (data.pa_reporter_id) return data.pa_reporter_id;

  const id = crypto.randomUUID();
  await chrome.storage.local.set({ pa_reporter_id: id });
  return id;
}

// ─── Analysis Submission ──────────────────────────────────────────────────────

async function submitAnalysis(analysisData) {
  try {
    if (!(await isAutoAnalyzeEnabled())) {
      return { success: false, message: 'Automatic analysis is paused.' };
    }

    const reporterId = await getOrCreateReporterId();
    const result = await apiFetch('/analyze', {
      method: 'POST',
      body: { ...analysisData, reporterId },
    });

    // Update the extension badge based on risk level
    updateBadge(result.data?.riskLevel);

    return { success: true, data: result.data };
  } catch (err) {
    console.error('[Privacy Analyzer] Analysis submission failed:', err.message);
    // Don't fail silently — return a degraded result
    return { success: false, message: 'Backend unavailable. Analysis not recorded.' };
  }
}

// ─── Website Status (for link badges) ────────────────────────────────────────

async function getWebsiteStatus(domain) {
  if (!(await isAutoAnalyzeEnabled())) {
    return { success: false, message: 'Automatic analysis is paused.' };
  }

  // Check cache first
  const cached = websiteCache.get(domain);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return { success: true, data: cached.data };
  }

  try {
    const result = await apiFetch(`/websites/${encodeURIComponent(domain)}`);
    const data = result.data;

    websiteCache.set(domain, { data, timestamp: Date.now() });
    return { success: true, data };
  } catch (err) {
    if (err.status === 404) {
      // Site has never been analyzed — not an error
      websiteCache.set(domain, { data: null, timestamp: Date.now() });
      return { success: true, data: null };
    }
    return { success: false, message: err.message };
  }
}

// ─── Batch Website Lookup (for link badges) ──────────────────────────────────

async function lookupWebsites(domains) {
  if (!(await isAutoAnalyzeEnabled())) {
    return { success: false, message: 'Automatic analysis is paused.' };
  }

  if (!Array.isArray(domains) || domains.length === 0) {
    return { success: true, data: {} };
  }

  const normalized = [
    ...new Set(
      domains
        .filter((d) => typeof d === 'string' && d.trim())
        .map((d) => d.trim().toLowerCase().replace(/^www\./, ''))
    ),
  ].slice(0, 20);

  const results = {};
  const uncached = [];

  for (const domain of normalized) {
    const cached = websiteCache.get(domain);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      if (cached.data) results[domain] = cached.data;
    } else {
      uncached.push(domain);
    }
  }

  if (uncached.length === 0) {
    return { success: true, data: results };
  }

  try {
    const response = await apiFetch('/websites/lookup', {
      method: 'POST',
      body: { domains: uncached },
    });

    const fetched = response.data?.results || {};
    const now = Date.now();

    for (const domain of uncached) {
      const record = fetched[domain] || null;
      websiteCache.set(domain, { data: record, timestamp: now });
      if (record) results[domain] = record;
    }

    return { success: true, data: results };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

// ─── Badge Display ────────────────────────────────────────────────────────────

/**
 * Show a colored badge on the extension icon reflecting the current tab's risk level.
 */
function updateBadge(riskLevel) {
  const badges = {
    LOW: { text: '✓', color: '#22c55e' },
    MODERATE: { text: '!', color: '#f59e0b' },
    HIGH: { text: '!!', color: '#ef4444' },
    CRITICAL: { text: '✕', color: '#7f1d1d' },
  };

  const badge = badges[riskLevel];
  if (!badge) {
    chrome.action.setBadgeText({ text: '' });
    return;
  }

  chrome.action.setBadgeText({ text: badge.text });
  chrome.action.setBadgeBackgroundColor({ color: badge.color });
}

// ─── Tab Change Listener ──────────────────────────────────────────────────────

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab.url) return;

    const domain = new URL(tab.url).hostname.replace(/^www\./, '');
    const cached = websiteCache.get(domain);

    if (cached?.data) {
      updateBadge(cached.data.riskLevel);
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
  } catch {
    // Tab may have been closed — ignore
  }
});
