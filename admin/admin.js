/**
 * admin.js — Admin Dashboard Controller.
 *
 * All API calls include: Authorization: Bearer <token>
 * Token is stored in localStorage (admin panel is a chrome-extension:// page).
 * If the token is missing or invalid, the login screen is shown.
 *
 * API URL is loaded from extension-config.js (included before this script in admin.html).
 */

// API base URL — set by extension-config.js loaded before this script
const API_BASE = (typeof EXTENSION_CONFIG !== 'undefined') ? EXTENSION_CONFIG.API_BASE : 'https://security-analyzer-api-jti9.onrender.com/api';

let adminToken = null;
let adminUser  = null;

// ─── Startup ──────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  // Check if already logged in
  adminToken = localStorage.getItem('pa_admin_token');

  if (adminToken) {
    verifyAndLoad();
  }

  // Login form submission
  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    hideEl('login-error');

    const email    = document.getElementById('admin-email').value.trim();
    const password = document.getElementById('admin-password').value;
    const btn      = document.getElementById('login-btn');

    btn.disabled    = true;
    btn.textContent = 'Signing in...';

    try {
      const result = await apiPost('/auth/login', { email, password });

      if (result.data.user.role !== 'ADMIN') {
        showError('login-error', 'Access denied. This panel requires ADMIN role.');
        btn.disabled    = false;
        btn.textContent = 'Sign In';
        return;
      }

      adminToken = result.data.token;
      adminUser  = result.data.user;

      localStorage.setItem('pa_admin_token', adminToken);
      showDashboard();
    } catch (err) {
      showError('login-error', err.message || 'Login failed.');
      btn.disabled    = false;
      btn.textContent = 'Sign In';
    }
  });

  // Logout
  document.getElementById('admin-logout').addEventListener('click', logout);

  // Sidebar navigation
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const section = btn.dataset.section;
      document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`section-${section}`).classList.add('active');

      // Lazy-load section data
      if (section === 'reports')  loadReports();
      if (section === 'reviews')  loadReviews();
      if (section === 'websites') loadWebsites();
      if (section === 'insights') loadInsights();
    });
  });

  // Report filters
  document.getElementById('report-status-filter').addEventListener('change', loadReports);
  document.getElementById('report-severity-filter').addEventListener('change', loadReports);
  document.getElementById('refresh-reports').addEventListener('click', loadReports);
  document.getElementById('refresh-reviews').addEventListener('click', loadReviews);

  document.getElementById('website-risk-filter').addEventListener('change', loadWebsites);
  document.getElementById('website-bl-filter').addEventListener('change', loadWebsites);
  document.getElementById('refresh-websites').addEventListener('click', loadWebsites);
});

// ─── Auth ─────────────────────────────────────────────────────────────────────

async function verifyAndLoad() {
  try {
    const result = await apiGet('/auth/me');
    if (result.data.user.role !== 'ADMIN') throw new Error('Not admin');
    adminUser = result.data.user;
    showDashboard();
  } catch {
    localStorage.removeItem('pa_admin_token');
    adminToken = null;
  }
}

function showDashboard() {
  hideEl('login-screen');
  document.getElementById('dashboard').classList.remove('hidden');
  document.getElementById('admin-name').textContent = adminUser?.name || 'Admin';
  loadStatistics();
}

function logout() {
  localStorage.removeItem('pa_admin_token');
  adminToken = null;
  adminUser  = null;
  document.getElementById('dashboard').classList.add('hidden');
  document.getElementById('login-screen').classList.remove('hidden');
}

// ─── Statistics ───────────────────────────────────────────────────────────────

async function loadStatistics() {
  try {
    const result = await apiGet('/admin/statistics');
    const d = result.data;
    document.getElementById('stat-users').textContent       = d.totalUsers;
    document.getElementById('stat-websites').textContent    = d.totalWebsites;
    document.getElementById('stat-reviews').textContent     = d.totalReviews;
    document.getElementById('stat-reports').textContent     = d.totalReports;
    document.getElementById('stat-blacklisted').textContent = d.blacklisted;
    document.getElementById('stat-highrisk').textContent    = d.highRisk;
  } catch (err) {
    console.error('Stats error:', err);
  }
}

// ─── Reports ──────────────────────────────────────────────────────────────────

async function loadReports() {
  const status   = document.getElementById('report-status-filter').value;
  const severity = document.getElementById('report-severity-filter').value;
  const params   = new URLSearchParams();
  if (status)   params.set('status',   status);
  if (severity) params.set('severity', severity);

  try {
    const result  = await apiGet(`/admin/reports?${params}`);
    const reports = result.data.reports;
    const tbody   = document.getElementById('reports-tbody');
    tbody.innerHTML = '';

    if (!reports.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px;">No reports found.</td></tr>';
      return;
    }

    for (const r of reports) {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="truncate" title="${esc(r.websiteId?.domain || '?')}">${esc(r.websiteId?.domain || '?')}</td>
        <td>${esc(formatReason(r.reason))}</td>
        <td><span class="badge badge-${r.severity?.toLowerCase()}">${r.severity}</span></td>
        <td><span class="badge badge-${r.status?.toLowerCase()}">${r.status}</span></td>
        <td class="text-muted">${esc(r.userId?.name || '--')}</td>
        <td class="text-muted">${formatDate(r.createdAt)}</td>
        <td>
          <div class="btn-row">
            <select class="filter-select" id="status-sel-${r._id}" style="padding:4px 6px;font-size:11px;">
              ${['PENDING','REVIEWED','RESOLVED','REJECTED'].map(s =>
                `<option value="${s}" ${r.status === s ? 'selected' : ''}>${s}</option>`
              ).join('')}
            </select>
            <button class="btn btn-xs btn-outline" onclick="updateReportStatus('${r._id}')">Update</button>
            <button class="btn btn-xs btn-danger" onclick="deleteReport('${r._id}')">Delete</button>
          </div>
        </td>
      `;
      tbody.appendChild(tr);
    }
  } catch (err) {
    showTableError('reports-tbody', 7, err.message);
  }
}

async function updateReportStatus(id) {
  const status = document.getElementById(`status-sel-${id}`)?.value;
  if (!status) return;
  try {
    await apiPatch(`/admin/reports/${id}`, { status });
    loadReports();
    loadStatistics();
  } catch (err) {
    alert('Error: ' + err.message);
  }
}

async function deleteReport(id) {
  if (!confirm('Permanently delete this report?')) return;
  try {
    await apiDelete(`/admin/reports/${id}`);
    loadReports();
    loadStatistics();
  } catch (err) {
    alert('Error: ' + err.message);
  }
}

// ─── Reviews ──────────────────────────────────────────────────────────────────

async function loadReviews() {
  try {
    const result  = await apiGet('/admin/reviews');
    const reviews = result.data.reviews;
    const tbody   = document.getElementById('reviews-tbody');
    tbody.innerHTML = '';

    if (!reviews.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px;">No reviews found.</td></tr>';
      return;
    }

    for (const r of reviews) {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="truncate" title="${esc(r.websiteId?.domain || '?')}">${esc(r.websiteId?.domain || '?')}</td>
        <td>${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</td>
        <td class="truncate" title="${esc(r.comment)}">${esc(r.comment)}</td>
        <td class="text-muted">${esc(r.userId?.name || '--')}</td>
        <td><span class="badge badge-${r.status?.toLowerCase()}">${r.status}</span></td>
        <td class="text-muted">${formatDate(r.createdAt)}</td>
        <td>
          ${r.status === 'ACTIVE'
            ? `<button class="btn btn-xs btn-danger" onclick="removeReview('${r._id}')">Remove</button>`
            : '<span class="text-muted" style="font-size:11px;">Removed</span>'}
        </td>
      `;
      tbody.appendChild(tr);
    }
  } catch (err) {
    showTableError('reviews-tbody', 7, err.message);
  }
}

async function removeReview(id) {
  if (!confirm('Remove this review? It will be marked as removed (soft delete).')) return;
  try {
    await apiDelete(`/admin/reviews/${id}`);
    loadReviews();
    loadStatistics();
  } catch (err) {
    alert('Error: ' + err.message);
  }
}

// ─── Websites ─────────────────────────────────────────────────────────────────

async function loadWebsites() {
  const riskLevel    = document.getElementById('website-risk-filter').value;
  const isBlacklisted = document.getElementById('website-bl-filter').value;
  const params = new URLSearchParams();
  if (riskLevel)     params.set('riskLevel',     riskLevel);
  if (isBlacklisted) params.set('isBlacklisted', isBlacklisted);

  try {
    const result   = await apiGet(`/admin/websites?${params}`);
    const websites = result.data.websites;
    const tbody    = document.getElementById('websites-tbody');
    tbody.innerHTML = '';

    if (!websites.length) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:24px;">No websites found.</td></tr>';
      return;
    }

    for (const w of websites) {
      const riskClass = { LOW: 'badge-low-risk', MODERATE: 'badge-moderate', HIGH: 'badge-high', CRITICAL: 'badge-critical' }[w.riskLevel] || '';
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="truncate" title="${esc(w.domain)}">${esc(w.domain)}</td>
        <td>${w.privacyScore ?? '--'}</td>
        <td>${w.riskLevel ? `<span class="badge ${riskClass}">${w.riskLevel}</span>` : '--'}</td>
        <td>${w.totalReviews}</td>
        <td>${w.totalReports}</td>
        <td>${w.isBlacklisted ? '<span class="badge badge-critical">Yes</span>' : '<span class="text-muted">No</span>'}</td>
        <td>${w.isRisky ? '<span class="badge badge-high">Yes</span>' : '<span class="text-muted">No</span>'}</td>
        <td>
          <div class="btn-row">
            <button class="btn btn-xs ${w.isBlacklisted ? 'btn-success' : 'btn-danger'}"
              onclick="toggleBlacklist('${w._id}', ${!w.isBlacklisted}, '${esc(w.domain)}')">
              ${w.isBlacklisted ? 'Unblacklist' : 'Blacklist'}
            </button>
            <button class="btn btn-xs ${w.isRisky ? 'btn-outline' : 'btn-outline'}"
              onclick="toggleRisky('${w._id}', ${!w.isRisky})">
              ${w.isRisky ? 'Mark Safe' : 'Mark Risky'}
            </button>
          </div>
        </td>
      `;
      tbody.appendChild(tr);
    }
  } catch (err) {
    showTableError('websites-tbody', 8, err.message);
  }
}

async function toggleBlacklist(id, isBlacklisted, domain) {
  const reason = isBlacklisted
    ? prompt(`Enter reason for blacklisting ${domain}:`)
    : null;

  if (isBlacklisted && !reason) return; // Admin cancelled

  try {
    await apiPatch(`/admin/websites/${id}`, { isBlacklisted, blacklistReason: reason || null });
    loadWebsites();
    loadStatistics();
  } catch (err) {
    alert('Error: ' + err.message);
  }
}

async function toggleRisky(id, isRisky) {
  try {
    await apiPatch(`/admin/websites/${id}`, { isRisky });
    loadWebsites();
  } catch (err) {
    alert('Error: ' + err.message);
  }
}

// ─── Insights ─────────────────────────────────────────────────────────────────

async function loadInsights() {
  try {
    const result = await apiGet('/admin/insights');
    const d      = result.data;

    // Top reported
    const reportedList = document.getElementById('top-reported-list');
    reportedList.innerHTML = d.topReported.map(s =>
      `<li>
        <span class="site-name">${esc(s.domain)}</span>
        <span class="site-meta">${s.totalReports} reports ${s.isBlacklisted ? '🔴' : ''}</span>
       </li>`
    ).join('') || '<li style="color:var(--muted)">No data yet</li>';

    // Highest risk
    const riskList = document.getElementById('highest-risk-list');
    riskList.innerHTML = d.highestRisk.map(s =>
      `<li>
        <span class="site-name">${esc(s.domain)}</span>
        <span class="site-meta">${s.riskLevel} · ${s.riskScore}/100</span>
       </li>`
    ).join('') || '<li style="color:var(--muted)">No data yet</li>';

    // Risk distribution
    const distEl   = document.getElementById('risk-distribution');
    const colors   = { CRITICAL: '#dc2626', HIGH: '#ef4444', MODERATE: '#f59e0b', LOW: '#22c55e', null: '#6b7280' };
    const maxCount = Math.max(...d.riskDistribution.map(r => r.count), 1);
    distEl.innerHTML = d.riskDistribution.map(r =>
      `<div class="dist-row">
        <span class="dist-label">${r._id || 'N/A'}</span>
        <div class="dist-bar-wrap">
          <div class="dist-bar" style="width:${Math.round((r.count / maxCount) * 100)}%;background:${colors[r._id] || '#6b7280'}"></div>
        </div>
        <span class="dist-count">${r.count}</span>
       </div>`
    ).join('') || '<span style="color:var(--muted)">No data</span>';

    // Pending count
    document.getElementById('pending-count').textContent = d.pendingReports;

  } catch (err) {
    console.error('Insights error:', err);
  }
}

// ─── API Helpers ──────────────────────────────────────────────────────────────

function authHeaders() {
  return {
    'Content-Type': 'application/json',
    ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
  };
}

async function apiGet(path) {
  const res  = await fetch(`${API_BASE}${path}`, { headers: authHeaders() });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.message || 'Request failed'), { status: res.status });
  if (res.status === 401) logout();
  return data;
}

async function apiPost(path, body) {
  const res  = await fetch(`${API_BASE}${path}`, { method: 'POST', headers: authHeaders(), body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.message || 'Request failed'), { status: res.status });
  return data;
}

async function apiPatch(path, body) {
  const res  = await fetch(`${API_BASE}${path}`, { method: 'PATCH', headers: authHeaders(), body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.message || 'Request failed'), { status: res.status });
  return data;
}

async function apiDelete(path) {
  const res  = await fetch(`${API_BASE}${path}`, { method: 'DELETE', headers: authHeaders() });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.message || 'Request failed'), { status: res.status });
  return data;
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function esc(str) {
  return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function formatDate(dateStr) {
  if (!dateStr) return '--';
  return new Date(dateStr).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
}

function formatReason(reason) {
  const map = {
    PHISHING: 'Phishing', SCAM: 'Scam', MALWARE: 'Malware',
    FAKE_WEBSITE: 'Fake Website', SUSPICIOUS_LOGIN: 'Suspicious Login',
    PRIVACY_VIOLATION: 'Privacy Violation', EXCESSIVE_TRACKING: 'Excessive Tracking',
    OTHER: 'Other',
  };
  return map[reason] || reason;
}

function showError(id, msg) {
  const el = document.getElementById(id);
  if (el) { el.textContent = msg; el.classList.remove('hidden'); }
}

function hideEl(id) { document.getElementById(id)?.classList.add('hidden'); }

function showTableError(tbodyId, cols, msg) {
  document.getElementById(tbodyId).innerHTML =
    `<tr><td colspan="${cols}" style="text-align:center;color:var(--danger);padding:16px;">Error: ${esc(msg)}</td></tr>`;
}
