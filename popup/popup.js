/**
 * popup.js — Extension popup controller.
 *
 * Flow:
 *   1. Get the active tab URL
 *   2. Ask the background service worker for stored auth (JWT + user)
 *   3. Fetch website analysis data from backend
 *   4. Fetch reviews and report summary
 *   5. Render the UI
 *   6. Handle login/register/review/report form submissions
 *
 * API URL is loaded from extension-config.js (included before this script in popup.html).
 */

// API base URL — set by extension-config.js loaded before this script
const API_BASE = (typeof EXTENSION_CONFIG !== 'undefined') ? EXTENSION_CONFIG.API_BASE : 'https://security-analyzer-api-jti9.onrender.com/api';

// ─── Startup ──────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {
  let currentDomain = '';
  let currentUrl    = '';
  let currentUser   = null;
  let currentToken  = null;
  let selectedRating = 0;

  try {
    // 1. Get active tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url) return;

    currentUrl = tab.url;
    try {
      const parsed = new URL(currentUrl);
      currentDomain = parsed.hostname.replace(/^www\./, '');
    } catch {
      currentDomain = currentUrl;
    }

    document.getElementById('site-domain').textContent = currentDomain;

    // 2. Get stored auth and auto-analyze preference
    const [authData, autoSetting] = await Promise.all([
      sendToBackground('GET_TOKEN', {}),
      sendToBackground('GET_AUTO_ANALYZE', {}),
    ]);
    currentToken = authData.token;
    currentUser  = authData.user;

    const autoCheckbox = document.getElementById('auto-analyze-checkbox');
    if (autoCheckbox) {
      autoCheckbox.checked = autoSetting.enabled !== false;
      autoCheckbox.addEventListener('change', async () => {
        await sendToBackground('SET_AUTO_ANALYZE', { enabled: autoCheckbox.checked });
      });
    }

    updateUserBadge(currentUser);
    updateReviewPanel(currentUser);

    // 3. Load website data
    await loadWebsiteData(currentDomain);

    // 4. Load community data
    await Promise.all([
      loadReviews(currentDomain),
      loadReportSummary(currentDomain),
    ]);

  } catch (err) {
    console.error('[Popup] Startup error:', err);
  }

  // ─── Tab Switching ──────────────────────────────────────────────────────────

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.remove('hidden');
    });
  });

  // ─── Auth Toggle (Login ↔ Register) ────────────────────────────────────────

  document.querySelectorAll('.auth-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.auth-tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const isRegister = btn.dataset.auth === 'register';
      document.getElementById('register-name-field').classList.toggle('hidden', !isRegister);
      document.getElementById('auth-submit').textContent = isRegister ? 'Create Account' : 'Log In';
      document.getElementById('auth-password').setAttribute('autocomplete',
        isRegister ? 'new-password' : 'current-password');
      hideError('auth-error');
    });
  });

  // ─── Auth Form Submission ───────────────────────────────────────────────────

  document.getElementById('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError('auth-error');

    const isRegister = document.querySelector('.auth-tab-btn.active').dataset.auth === 'register';
    const email    = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    const name     = document.getElementById('reg-name').value.trim();

    const btn = document.getElementById('auth-submit');
    btn.disabled = true;
    btn.textContent = 'Please wait...';

    try {
      const endpoint = isRegister ? '/auth/register' : '/auth/login';
      const body = isRegister ? { name, email, password } : { email, password };

      const result = await apiPost(endpoint, body);

      currentToken = result.data.token;
      currentUser  = result.data.user;

      // Store JWT in service worker (uses chrome.storage.local — safer than localStorage)
      await sendToBackground('SET_TOKEN', { token: currentToken, user: currentUser });

      updateUserBadge(currentUser);
      updateReviewPanel(currentUser);
    } catch (err) {
      showError('auth-error', err.message || 'Authentication failed.');
    } finally {
      btn.disabled = false;
      btn.textContent = isRegister ? 'Create Account' : 'Log In';
    }
  });

  // ─── Logout ────────────────────────────────────────────────────────────────

  document.getElementById('logout-btn').addEventListener('click', async () => {
    await sendToBackground('CLEAR_TOKEN', {});
    currentToken = null;
    currentUser  = null;
    updateUserBadge(null);
    updateReviewPanel(null);
  });

  // ─── Star Rating Input ──────────────────────────────────────────────────────

  document.querySelectorAll('#star-input .star').forEach(star => {
    star.addEventListener('click', () => {
      selectedRating = parseInt(star.dataset.value);
      updateStarInput(selectedRating);
    });
    star.addEventListener('mouseover', () => {
      updateStarInput(parseInt(star.dataset.value));
    });
    star.addEventListener('mouseout', () => {
      updateStarInput(selectedRating);
    });
  });

  // ─── Character Count ────────────────────────────────────────────────────────

  document.getElementById('review-comment').addEventListener('input', function() {
    document.getElementById('comment-count').textContent = `${this.value.length}/1000`;
  });

  // ─── Submit Review ──────────────────────────────────────────────────────────

  document.getElementById('submit-review-btn').addEventListener('click', async () => {
    hideError('review-error');

    if (!selectedRating) {
      return showError('review-error', 'Please select a star rating.');
    }

    const comment = document.getElementById('review-comment').value.trim();
    if (comment.length < 10) {
      return showError('review-error', 'Review must be at least 10 characters.');
    }

    const title = document.getElementById('review-title').value.trim();
    const btn   = document.getElementById('submit-review-btn');
    btn.disabled = true;
    btn.textContent = 'Submitting...';

    try {
      await apiPost(`/websites/${encodeURIComponent(currentDomain)}/reviews`,
        { rating: selectedRating, title: title || undefined, comment },
        currentToken
      );

      // Refresh community tab
      await loadReviews(currentDomain);
      document.getElementById('review-comment').value = '';
      document.getElementById('review-title').value  = '';
      selectedRating = 0;
      updateStarInput(0);

      // Switch to community tab to show the new review
      document.querySelector('[data-tab="community"]').click();
    } catch (err) {
      if (err.status === 409) {
        document.getElementById('existing-review-notice').classList.remove('hidden');
      }
      showError('review-error', err.message || 'Failed to submit review.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Submit Review';
    }
  });

  // ─── Report Modal ───────────────────────────────────────────────────────────

  document.getElementById('report-btn').addEventListener('click', () => {
    if (!currentUser) {
      document.querySelector('[data-tab="review"]').click();
      return;
    }
    document.getElementById('report-modal').classList.remove('hidden');
  });

  document.getElementById('cancel-report-btn').addEventListener('click', () => {
    document.getElementById('report-modal').classList.add('hidden');
  });

  document.getElementById('submit-report-btn').addEventListener('click', async () => {
    hideError('report-error');
    const reason      = document.getElementById('report-reason').value;
    const description = document.getElementById('report-description').value.trim();

    if (!reason) return showError('report-error', 'Please select a reason.');

    const btn = document.getElementById('submit-report-btn');
    btn.disabled = true;
    btn.textContent = 'Submitting...';

    try {
      await apiPost(`/websites/${encodeURIComponent(currentDomain)}/reports`,
        { reason, description: description || undefined },
        currentToken
      );
      document.getElementById('report-modal').classList.add('hidden');
      await loadReportSummary(currentDomain);
    } catch (err) {
      showError('report-error', err.message || 'Failed to submit report.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Submit Report';
    }
  });

  // ─── Data Loaders ───────────────────────────────────────────────────────────

  async function loadWebsiteData(domain) {
    try {
      const result = await apiGet(`/websites/${encodeURIComponent(domain)}`);
      const data   = result.data;

      renderScoreSection(data);
      renderSignals(data);

      if (data.lastAnalyzedAt) {
        const ago = timeAgo(new Date(data.lastAnalyzedAt));
        document.getElementById('analysis-age').textContent = `Last analyzed ${ago}`;
      }
    } catch (err) {
      if (err.status !== 404) {
        console.warn('[Popup] Website data error:', err.message);
      }
      // Show default state for new/unanalyzed sites
      renderDefaultScoreSection();
    }
  }

  async function loadReviews(domain) {
    try {
      const result  = await apiGet(`/websites/${encodeURIComponent(domain)}/reviews`);
      const reviews = result.data.reviews || [];

      const container = document.getElementById('reviews-container');
      container.innerHTML = '';

      if (reviews.length === 0) {
        container.innerHTML = '<div class="empty-state"><p>No reviews yet. Be the first!</p></div>';
        return;
      }

      for (const r of reviews.slice(0, 5)) {
        const card = document.createElement('div');
        card.className = 'review-card';
        card.innerHTML = `
          <div class="review-header">
            <span class="review-author">${escapeHtml(r.userId?.name || 'Anonymous')}</span>
            <span class="review-stars">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span>
          </div>
          ${r.title ? `<div style="font-size:12px;font-weight:600;margin-bottom:3px;">${escapeHtml(r.title)}</div>` : ''}
          <div class="review-comment">${escapeHtml(r.comment)}</div>
          ${r.helpfulCount > 0 ? `<div class="review-helpful">👍 ${r.helpfulCount} found helpful</div>` : ''}
        `;
        container.appendChild(card);
      }
    } catch (err) {
      console.warn('[Popup] Reviews error:', err.message);
    }
  }

  async function loadReportSummary(domain) {
    try {
      const result = await apiGet(`/websites/${encodeURIComponent(domain)}/reports/summary`);
      document.getElementById('total-reports').textContent = result.data.totalReports ?? 0;
    } catch {
      document.getElementById('total-reports').textContent = '0';
    }
  }

  // ─── Renderers ──────────────────────────────────────────────────────────────

  function renderScoreSection(data) {
    const score = data.privacyScore ?? 0;
    const level = data.riskLevel ?? 'MODERATE';

    document.getElementById('privacy-score').textContent = score;

    // Animate the SVG ring: circumference = 2π × 34 ≈ 213.6
    const circumference = 213.6;
    const offset = circumference - (score / 100) * circumference;
    const ring = document.getElementById('ring-fill');
    ring.style.strokeDashoffset = offset;

    const colors = { LOW: '#22c55e', MODERATE: '#f59e0b', HIGH: '#ef4444', CRITICAL: '#dc2626' };
    ring.style.stroke = colors[level] || '#6366f1';

    const badge = document.getElementById('risk-level-badge');
    badge.textContent = levelLabel(level);
    badge.className   = `risk-badge ${level}`;

    document.getElementById('community-rating').textContent =
      data.communityRating ? data.communityRating.toFixed(1) : '--';
    document.getElementById('total-reviews').textContent = data.totalReviews ?? 0;
    document.getElementById('star-display').textContent = data.communityRating
      ? '★'.repeat(Math.round(data.communityRating)) + '☆'.repeat(5 - Math.round(data.communityRating))
      : '';
  }

  function renderDefaultScoreSection() {
    document.getElementById('privacy-score').textContent = '--';
    document.getElementById('risk-level-badge').textContent = 'Not Analyzed';
    document.getElementById('analysis-age').textContent = 'Visit a webpage to trigger analysis';
  }

  function renderSignals(data) {
    const noData = document.getElementById('no-data-signals');

    const hasCritical = renderSignalList('critical-list', 'critical-signals', data.criticalSignals);
    const hasWarning  = renderSignalList('warning-list',  'warning-signals',  data.warningSignals);
    const hasPositive = renderSignalList('positive-list', 'positive-signals', data.positiveSignals);

    noData.classList.toggle('hidden', hasCritical || hasWarning || hasPositive);
  }

  function renderSignalList(listId, groupId, signals) {
    const group = document.getElementById(groupId);
    const list  = document.getElementById(listId);

    if (!signals || signals.length === 0) {
      group.classList.add('hidden');
      return false;
    }

    list.innerHTML = '';
    for (const s of signals) {
      const li = document.createElement('li');
      li.textContent = s;
      list.appendChild(li);
    }
    group.classList.remove('hidden');
    return true;
  }

  // ─── UI Helpers ─────────────────────────────────────────────────────────────

  function updateUserBadge(user) {
    const badge = document.getElementById('user-badge');
    if (user) {
      badge.textContent = user.name || user.email;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }

  function updateReviewPanel(user) {
    document.getElementById('auth-gate').classList.toggle('hidden', !!user);
    document.getElementById('review-form-panel').classList.toggle('hidden', !user);
  }

  function updateStarInput(value) {
    document.querySelectorAll('#star-input .star').forEach((s, i) => {
      s.classList.toggle('active', i < value);
    });
  }

  function showError(id, msg) {
    const el = document.getElementById(id);
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function hideError(id) {
    document.getElementById(id).classList.add('hidden');
  }

  function levelLabel(level) {
    return { LOW: '✓ Low Risk', MODERATE: '~ Moderate Risk', HIGH: '⚠ High Risk', CRITICAL: '✕ Critical Risk' }[level] || level;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function timeAgo(date) {
    const diffMs   = Date.now() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1)  return 'just now';
    if (diffMins < 60) return `${diffMins} min ago`;
    const diffHrs = Math.floor(diffMins / 60);
    if (diffHrs < 24)  return `${diffHrs}h ago`;
    return `${Math.floor(diffHrs / 24)}d ago`;
  }

  // ─── API Helpers ─────────────────────────────────────────────────────────────

  async function apiGet(path, token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token || currentToken) headers['Authorization'] = `Bearer ${token || currentToken}`;

    const res  = await fetch(`${API_BASE}${path}`, { headers });
    const data = await res.json();
    if (!res.ok) {
      const msg = (Array.isArray(data.errors) && data.errors.length > 0)
        ? data.errors[0]
        : (data.message || 'Request failed');
      throw Object.assign(new Error(msg), { status: res.status });
    }
    return data;
  }

  async function apiPost(path, body, token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token || currentToken) headers['Authorization'] = `Bearer ${token || currentToken}`;

    const res  = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      const msg = (Array.isArray(data.errors) && data.errors.length > 0)
        ? data.errors[0]
        : (data.message || 'Request failed');
      throw Object.assign(new Error(msg), { status: res.status });
    }
    return data;
  }

  // ─── Background Message Helper ────────────────────────────────────────────

  function sendToBackground(type, payload) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type, payload }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(response || {});
        }
      });
    });
  }
});
