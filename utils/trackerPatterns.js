/**
 * trackerPatterns.js — Maintained list of tracker detection patterns.
 *
 * WHY A SEPARATE FILE?
 *   Content scripts have size and complexity constraints. Keeping patterns
 *   here makes them easy to update without touching the core analysis logic.
 *
 * HOW DETECTION WORKS:
 *   For each <script src="..."> and <iframe src="..."> on the page,
 *   we test the src attribute against these regex patterns.
 *   A match counts as a tracker detection for that category.
 *
 * LIMITATION:
 *   This only detects trackers loaded as script/iframe elements with
 *   visible src attributes. Dynamically-injected trackers or trackers
 *   loaded via fetch() are NOT detected by this method.
 *   This is an inherent browser security limitation, not a bug.
 */

const TRACKER_PATTERNS = {
  /**
   * Analytics trackers — measure site usage and user behaviour.
   * Example: Google Analytics, Matomo, Hotjar
   */
  analytics: [
    /google-analytics\.com/i,
    /googletagmanager\.com/i,
    /analytics\.google\.com/i,
    /matomo\.org/i,
    /hotjar\.com/i,
    /mixpanel\.com/i,
    /segment\.io/i,
    /amplitude\.com/i,
    /heap\.io/i,
    /fullstory\.com/i,
    /clarity\.ms/i,
  ],

  /**
   * Advertising trackers — serve ads and track ad conversions.
   * Example: DoubleClick, Meta Pixel, Amazon Ads
   */
  advertising: [
    /doubleclick\.net/i,
    /googlesyndication\.com/i,
    /adserver/i,
    /adsystem/i,
    /adnxs\.com/i,
    /facebook\.net\/en_US\/fbevents/i,
    /connect\.facebook\.net/i,
    /amazon-adsystem\.com/i,
    /ads\.twitter\.com/i,
    /ad\.doubleclick\.net/i,
    /pagead2\.googlesyndication\.com/i,
  ],

  /**
   * Social media trackers — "Like" buttons and share widgets that
   * can track users across websites even if they don't click.
   */
  social: [
    /platform\.twitter\.com/i,
    /static\.ads-twitter\.com/i,
    /connect\.facebook\.net/i,
    /platform\.linkedin\.com/i,
    /apis\.google\.com\/js\/plusone/i,
    /widgets\.pinterest\.com/i,
    /platform\.instagram\.com/i,
  ],

  /**
   * Fingerprinting scripts — attempt to identify users without cookies
   * using browser/device properties.
   */
  fingerprinting: [
    /fingerprintjs/i,
    /fp\.js/i,
    /clientjs\.org/i,
    /evercookie/i,
    /canvas-fingerprinting/i,
  ],

  /**
   * Marketing automation and email tracking tools.
   */
  marketing: [
    /marketo\.com/i,
    /pardot\.com/i,
    /hubspot\.com/i,
    /eloqua\.com/i,
    /intercom\.io/i,
    /drift\.com/i,
    /crisp\.chat/i,
    /mailchimp\.com/i,
  ],
};

/**
 * Suspicious domain signals — heuristic checks on the hostname.
 * These are WARNING signals, not proof of maliciousness.
 *
 * @param {string} hostname - window.location.hostname
 * @returns {string[]} Array of human-readable signal descriptions
 */
function detectSuspiciousSignals(hostname) {
  const signals = [];

  // Suspicious TLDs often associated with abuse
  if (/\.(xyz|tk|ml|ga|cf|gq|top|club|icu|work|click|link|download)$/i.test(hostname)) {
    signals.push(`Suspicious TLD detected (.${hostname.split('.').pop()})`);
  }

  // IP address as hostname (legitimate sites use domain names)
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) {
    signals.push('IP address used as hostname instead of a domain name');
  }

  // Excessive subdomains (e.g. a.b.c.d.suspicious.com)
  if (hostname.split('.').length > 4) {
    signals.push('Unusually deep subdomain structure detected');
  }

  // Very long hostname (may indicate domain generation algorithm)
  if (hostname.length > 40) {
    signals.push('Unusually long domain name');
  }

  // Punycode encoding (used in homograph/IDN spoofing attacks)
  if (hostname.includes('xn--')) {
    signals.push('Punycode encoding detected (potential homograph attack)');
  }

  // Keywords commonly used in phishing / fake login pages
  if (/login[\-_]|secure[\-_]|verify[\-_]|update[\-_]|account[\-_]|free[\-_]/i.test(hostname)) {
    signals.push('Deceptive keyword pattern in domain name');
  }

  // Typosquat patterns (extra characters around well-known brand names)
  if (/paypa1|g00gle|amaz0n|micros0ft|app1e/i.test(hostname)) {
    signals.push('Possible typosquatting of a well-known brand');
  }

  return signals;
}

// Export for use in content.js
window.TrackerPatterns = { TRACKER_PATTERNS, detectSuspiciousSignals };
