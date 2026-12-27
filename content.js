/**
 * content.js — Privacy analysis content script.
 *
 * WHAT THIS SCRIPT DOES:
 *   1. Runs on every page load (injected by Chrome via manifest.json)
 *   2. Collects privacy signals available in the page context
 *   3. Sends them to the background service worker (which forwards to backend)
 *   4. Receives the risk result back and:
 *      a. Shows a warning overlay if the site is blacklisted
 *      b. Shows a warning toast if the site has low rating or reports
 *      c. Injects subtle risk badges next to links (debounced)
 *
 * CHROME EXTENSION ARCHITECTURE NOTE:
 *   Content scripts run in an isolated world inside the page.
 *   They have limited access compared to the background service worker.
 *   We use chrome.runtime.sendMessage() to pass data to the service worker,
 *   which makes the actual API calls. This is the recommended MV3 pattern.
 *
 * LIMITATIONS (documented honestly):
 *   - Only first-party (JS-accessible) cookies are counted.
 *     HttpOnly and SameSite=Strict cookies cannot be read.
 *   - Tracker detection only matches visible <script src> and <iframe src>.
 *     Dynamically-injected or fetch()-loaded trackers are NOT detected.
 *   - Security headers cannot be read from JS — the backend checks them.
 */

// ─── Skip injection on internal/extension pages ──────────────────────────────

const protocol = window.location.protocol;
const hostname = window.location.hostname;

const SKIP_PROTOCOLS = ['chrome:', 'chrome-extension:', 'about:', 'data:', 'javascript:'];
const SKIP_HOSTS = ['localhost', '127.0.0.1', '::1'];

if (SKIP_PROTOCOLS.includes(protocol) || SKIP_HOSTS.includes(hostname)) {
  // Do nothing — don't analyze extension pages or local dev servers
} else {
  initAnalysis();
}

// ─── Main Analysis Function ───────────────────────────────────────────────────

async function initAnalysis() {
  try {
    // Respect user's "Analyze automatically" toggle (default ON)
    const setting = await new Promise((resolve) => {
      chrome.storage.local.get(['pa_auto_analyze'], (result) => {
        if (chrome.runtime.lastError) {
          resolve({ pa_auto_analyze: true });
          return;
        }
        resolve(result || {});
      });
    });

    if (setting.pa_auto_analyze === false) {
      return;
    }

    const analysisData = collectAnalysisData();

    // Send data to background service worker for API submission
    // The service worker will send back the risk result
    chrome.runtime.sendMessage(
      { type: 'SUBMIT_ANALYSIS', payload: analysisData },
      (response) => {
        if (chrome.runtime.lastError) {
          // Background worker may not be ready yet — this is normal on first install
          console.debug('[Privacy Analyzer] Background not ready:', chrome.runtime.lastError.message);
          return;
        }

        if (response && response.success) {
          handleRiskResult(response.data);
        }
      }
    );

    // Also inject badges for links (independent of backend response)
    scheduleLinkBadgeInjection();

  } catch (err) {
    console.debug('[Privacy Analyzer] Analysis error:', err);
  }
}

// ─── Data Collection ──────────────────────────────────────────────────────────

/**
 * Collect all privacy signals that are accessible from the page context.
 * Only the hostname is included — never the full URL, path, or query string.
 * @returns {object} Analysis payload to send to the backend
 */
function collectAnalysisData() {
  const currentHostname = window.location.hostname;

  // 1. HTTPS check
  const httpsEnabled = window.location.protocol === 'https:';

  // 2. First-party cookie count (JS-accessible only)
  const cookieCount = document.cookie
    ? document.cookie.split(';').filter(c => c.trim()).length
    : 0;

  // 3. Tracker detection — match script/iframe src against pattern list
  const { trackerCount, trackerCategories } = detectTrackers();

  // 4. Suspicious domain heuristics
  const suspiciousSignals = detectSuspiciousDomain(currentHostname);

  // 5. Security headers — content scripts cannot read response headers
  //    We mark all as 'unknown' and let the backend attempt a server-side check
  const securityHeaders = {
    csp: 'unknown',
    hsts: 'unknown',
    xContentTypeOptions: 'unknown',
    xFrameOptions: 'unknown',
    referrerPolicy: 'unknown',
    permissionsPolicy: 'unknown',
  };

  return {
    hostname: currentHostname,
    httpsEnabled,
    cookieCount,
    trackerCount,
    trackerCategories,
    securityHeaders,
    suspiciousSignals,
  };
}

/**
 * Scan all <script src> and <iframe src> elements against tracker patterns.
 * Returns total count and a breakdown by category.
 */
function detectTrackers() {
  // Tracker patterns embedded directly to avoid cross-script dependency issues
  const PATTERNS = {
    analytics: [
      /google-analytics\.com/i, /googletagmanager\.com/i, /matomo\.org/i,
      /hotjar\.com/i, /mixpanel\.com/i, /amplitude\.com/i, /clarity\.ms/i,
    ],
    advertising: [
      /doubleclick\.net/i, /googlesyndication\.com/i, /adserver/i, /adsystem/i,
      /adnxs\.com/i, /connect\.facebook\.net/i, /amazon-adsystem\.com/i,
    ],
    social: [
      /platform\.twitter\.com/i, /connect\.facebook\.net/i,
      /platform\.linkedin\.com/i, /widgets\.pinterest\.com/i,
    ],
    fingerprinting: [
      /fingerprintjs/i, /evercookie/i,
    ],
    marketing: [
      /marketo\.com/i, /hubspot\.com/i, /intercom\.io/i, /drift\.com/i,
    ],
  };

  const elements = [
    ...document.querySelectorAll('script[src]'),
    ...document.querySelectorAll('iframe[src]'),
  ];

  const categories = { analytics: 0, advertising: 0, social: 0, fingerprinting: 0, marketing: 0 };
  let totalCount = 0;

  for (const el of elements) {
    const src = el.src || el.getAttribute('src') || '';
    for (const [category, patterns] of Object.entries(PATTERNS)) {
      for (const pattern of patterns) {
        if (pattern.test(src)) {
          categories[category]++;
          totalCount++;
          break; // Count each element once per category
        }
      }
    }
  }

  return { trackerCount: totalCount, trackerCategories: categories };
}

/**
 * Detect heuristic signals in the domain name.
 * These are WARNING signals — not proof of malice.
 */
function detectSuspiciousDomain(host) {
  const signals = [];

  if (/\.(xyz|tk|ml|ga|cf|gq|top|club|icu|work|click|link|download)$/i.test(host)) {
    signals.push(`Suspicious TLD (.${host.split('.').pop()})`);
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    signals.push('IP address used as hostname');
  }
  if (host.split('.').length > 4) {
    signals.push('Unusually deep subdomain structure');
  }
  if (host.length > 40) {
    signals.push('Unusually long domain name');
  }
  if (host.includes('xn--')) {
    signals.push('Punycode encoding detected');
  }
  if (/login[\-_]|secure[\-_]|verify[\-_]|update[\-_]|free[\-_]/i.test(host)) {
    signals.push('Deceptive keyword in domain name');
  }
  if (/paypa1|g00gle|amaz0n|micros0ft|app1e/i.test(host)) {
    signals.push('Possible typosquatting of a well-known brand');
  }

  return signals;
}

// ─── Risk Result Handling ─────────────────────────────────────────────────────

/**
 * Process and display the risk assessment returned from the backend.
 */
function handleRiskResult(data) {
  if (!data) return;

  // 1. Blacklisted site — show full-page warning
  if (data.isBlacklisted) {
    showBlacklistWarning(data);
    return;
  }

  // 2. High-risk or reported site — show dismissible toast
  if (data.riskLevel === 'CRITICAL' || data.riskLevel === 'HIGH') {
    showRiskToast(data);
  }
}

/**
 * Show a full-page blocking overlay for blacklisted sites.
 * Provides [Go Back] and [Continue Anyway] options.
 * IMPORTANT: We inform the user — we do not silently redirect.
 */
function showBlacklistWarning(data) {
  const overlay = document.createElement('div');
  overlay.id = 'pa-blacklist-overlay';
  overlay.innerHTML = `
    <div class="pa-warning-box">
      <div class="pa-warning-icon">⚠️</div>
      <h1>Website Flagged</h1>
      <p class="pa-subtitle">This website has been flagged by Privacy Analyzer administrators.</p>
      ${data.blacklistReason ? `<p class="pa-reason"><strong>Reason:</strong> ${escapeHtml(data.blacklistReason)}</p>` : ''}
      <p class="pa-disclaimer">
        This assessment is based on community reports and administrator review.
        It does not guarantee the site is malicious.
      </p>
      <div class="pa-actions">
        <button id="pa-go-back" class="pa-btn-danger">← Go Back</button>
        <button id="pa-continue" class="pa-btn-secondary">Continue Anyway</button>
      </div>
    </div>
  `;

  // Block page content
  document.documentElement.style.overflow = 'hidden';
  document.body.appendChild(overlay);

  document.getElementById('pa-go-back').addEventListener('click', () => {
    history.back();
  });

  document.getElementById('pa-continue').addEventListener('click', () => {
    overlay.remove();
    document.documentElement.style.overflow = '';
  });
}

/**
 * Show a dismissible toast for high-risk sites.
 * Auto-dismisses after 8 seconds.
 */
function showRiskToast(data) {
  const levelText = { HIGH: '⚠️ High Risk', CRITICAL: '🚨 Critical Risk' };
  const toast = document.createElement('div');
  toast.id = 'pa-risk-toast';
  toast.innerHTML = `
    <span class="pa-toast-icon">${data.riskLevel === 'CRITICAL' ? '🚨' : '⚠️'}</span>
    <div class="pa-toast-body">
      <strong>${levelText[data.riskLevel] || 'Risk Detected'}</strong>
      <p>Privacy score: ${data.privacyScore}/100. Assessment based on available signals.</p>
    </div>
    <button id="pa-toast-close">✕</button>
  `;

  document.body.appendChild(toast);

  // Auto-dismiss after 8 seconds
  const timer = setTimeout(() => toast.remove(), 8000);

  document.getElementById('pa-toast-close').addEventListener('click', () => {
    clearTimeout(timer);
    toast.remove();
  });
}

// ─── Link Badge Injection ─────────────────────────────────────────────────────

// Cache to avoid re-fetching the same domain repeatedly
const domainBadgeCache = new Map();
// Track domains currently being looked up so none is requested twice
const inFlightDomains = new Set();
// Map of domain -> pending link elements waiting for batch lookup response
const pendingLinksByDomain = new Map();
// Cap total unique external domains looked up per page load
const MAX_LINK_DOMAINS = 20;
let lookedUpDomainsCount = 0;

/**
 * Inject subtle risk badges next to links that have community scores.
 * Debounced to avoid spamming API calls on heavy link pages.
 * Uses MutationObserver to handle SPAs that add links dynamically.
 */
function scheduleLinkBadgeInjection() {
  // Initial pass
  injectLinkBadges();

  // Watch for dynamically added content (e.g. SPAs, infinite scroll)
  const observer = new MutationObserver(debounce(() => {
    injectLinkBadges();
  }, 1000));

  observer.observe(document.body, { childList: true, subtree: true });
}

async function injectLinkBadges() {
  const links = document.querySelectorAll('a[href]:not([data-pa-checked])');
  const domainsToFetch = [];

  for (const link of links) {
    // Mark as checked so we don't re-process it
    link.setAttribute('data-pa-checked', 'true');

    let domain;
    try {
      const url = new URL(link.href, window.location.href);
      // Only badge HTTP/HTTPS links, skip same-page anchors and internal links
      if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
      if (url.hostname === window.location.hostname) continue; // Skip same-domain links
      domain = url.hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      continue;
    }

    // Already resolved — inject immediately if known
    if (domainBadgeCache.has(domain)) {
      const cached = domainBadgeCache.get(domain);
      if (cached) injectBadgeOnLink(link, cached);
      continue;
    }

    // Queue link element for this domain while lookup is pending
    if (!pendingLinksByDomain.has(domain)) {
      pendingLinksByDomain.set(domain, []);
    }
    pendingLinksByDomain.get(domain).push(link);

    // Skip if already in-flight or already queued in this batch
    if (inFlightDomains.has(domain) || domainsToFetch.includes(domain)) {
      continue;
    }

    // Respect per-page cap of 20 unique external domains
    if (lookedUpDomainsCount + domainsToFetch.length >= MAX_LINK_DOMAINS) {
      continue;
    }

    domainsToFetch.push(domain);
  }

  if (domainsToFetch.length === 0) return;

  for (const domain of domainsToFetch) {
    inFlightDomains.add(domain);
  }
  lookedUpDomainsCount += domainsToFetch.length;

  // Send ONE batch lookup request per pass
  chrome.runtime.sendMessage(
    { type: 'LOOKUP_WEBSITES', payload: { domains: domainsToFetch } },
    (response) => {
      if (chrome.runtime.lastError) {
        for (const domain of domainsToFetch) {
          inFlightDomains.delete(domain);
        }
        return;
      }

      const results = (response && response.success && response.data) ? response.data : {};

      for (const domain of domainsToFetch) {
        inFlightDomains.delete(domain);
        const data = results[domain] || null;
        domainBadgeCache.set(domain, data);

        const waitingLinks = pendingLinksByDomain.get(domain) || [];
        pendingLinksByDomain.delete(domain);

        if (data) {
          for (const waitingLink of waitingLinks) {
            injectBadgeOnLink(waitingLink, data);
          }
        }
      }
    }
  );
}

/**
 * Create and insert a risk badge element after a link.
 */
function injectBadgeOnLink(link, websiteData) {
  if (!websiteData.riskLevel) return;

  // Don't add duplicate badges
  if (link.nextSibling && link.nextSibling.classList?.contains('pa-badge')) return;

  const badge = document.createElement('span');
  badge.className = `pa-badge pa-badge-${websiteData.riskLevel.toLowerCase()}`;

  const labels = {
    LOW: '✓ Low Risk',
    MODERATE: '~ Moderate',
    HIGH: '⚠ High Risk',
    CRITICAL: '✕ Critical',
  };

  badge.textContent = labels[websiteData.riskLevel] || websiteData.riskLevel;
  badge.title = `Privacy score: ${websiteData.privacyScore}/100 | Community rating: ${
    websiteData.communityRating ? websiteData.communityRating.toFixed(1) + '/5' : 'N/A'
  }`;

  link.insertAdjacentElement('afterend', badge);
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}
