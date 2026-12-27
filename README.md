# Crowdsourced Data Privacy & Website Risk Analyzer

[![CI](https://github.com/mahi006x/Crowdsourced-Data-Privacy-Analyzer/actions/workflows/ci.yml/badge.svg)](https://github.com/mahi006x/Crowdsourced-Data-Privacy-Analyzer/actions/workflows/ci.yml)

> A Chrome Extension that analyzes website privacy signals and aggregates community trust ratings to provide an explainable risk assessment for every website you visit.

---

## ⚠️ Important Disclaimer

This tool provides **informational risk assessments** based on available technical signals and community data.

- It does **NOT** definitively prove a website is safe or malicious.
- Scores are labeled: **Low Risk · Moderate · High Risk · Critical**
- "Low Risk" does not mean "completely safe."
- Community reports may contain false positives.
- Risk scoring is based on heuristics, not threat intelligence.

---

## Problem

Users have no easy way to understand the privacy posture of websites they visit. Questions like:
- Is this site using HTTPS?
- How many trackers is it loading?
- Has the community reported it as a scam?
- Do other users trust it?

...require technical knowledge most users don't have.

---

## Solution

A Chrome Extension that:
1. Automatically analyzes privacy signals on every page
2. Retrieves community-sourced reviews and reports
3. Computes a transparent, explainable risk score
4. Lets users contribute by rating and reporting websites
5. Gives administrators tools to moderate the community

---

## Features

- **Automatic privacy analysis** on every page visit
- **Explainable risk scores** (0–100) with positive/warning/critical signal breakdown
- **Community ratings** (1–5 stars) with review text
- **Website reporting** with predefined reason categories and auto-assigned severity
- **Blacklist enforcement** — flagged sites show a full-page warning with Go Back / Continue options
- **Authenticated reviews** — JWT-based auth prevents spam
- **Admin dashboard** — statistics, report management, review moderation, website blacklisting
- **Analytics insights** — most-reported sites, highest-risk sites, risk distribution

---

## Architecture

```mermaid
graph TD
    A[User Browser] --> B[Chrome Extension - Manifest V3]
    B --> C[content.js - Hostname Signals]
    B --> D[Background Service Worker]
    B --> E[Popup UI + Auto-Analyze Toggle]
    B --> F[Admin Panel]
    D --> G[Express REST API]
    G --> H[MongoDB - WebsiteAnalysis Snapshots]
    H --> I[Snapshot Aggregate - Median & Majority Vote]
    I --> J[Risk Engine]
    J --> K[Website Shared Score & Analysis Cache]
    G --> L[JWT Auth + RBAC]
    F --> G
```

---

## Technology Stack

| Layer | Technology |
|---|---|
| Browser Extension | Chrome Manifest V3 |
| Extension UI | HTML + CSS + Vanilla JavaScript |
| Backend | Node.js + Express v4 |
| Database | MongoDB + Mongoose |
| Authentication | JWT + bcryptjs |
| Security | Helmet, express-rate-limit, express-validator |
| Logging | Winston + Morgan |
| Testing | Jest |

---

## How It Works

1. **User visits a website** → `content.js` runs automatically
2. **Content script collects signals**: HTTPS status, cookie count, tracker patterns, suspicious domain heuristics
3. **Data sent to service worker** via `chrome.runtime.sendMessage()`
4. **Service worker POSTs to** `POST /api/analyze`
5. **Backend computes risk score** using `riskEngine.js` (technical signals + community data)
6. **Risk result returned** → extension badge updates, warnings shown if needed
7. **Popup opened** → shows score ring, explainable signals, community reviews
8. **User can rate/report** → stored in MongoDB, community rating recomputed
9. **Admin moderates** → blacklists, removes abusive reviews, updates report statuses

---

## Installation

### Prerequisites

- Node.js v18+
- MongoDB (local or Atlas)
- Google Chrome

### Backend Setup

```bash
# 1. Navigate to backend directory
cd "Chrome Extension/backend"

# 2. Copy environment template
copy .env.example .env

# 3. Edit .env — set MONGODB_URI and JWT_SECRET at minimum

# 4. Install dependencies
npm install

# 5. Create the first admin user
node seed.js

# 6. Start the backend server
npm start
```

Server runs at: `http://localhost:3000`  
Health check: `http://localhost:3000/api/health`

### MongoDB Setup Options

**Local (default):**
```
MONGODB_URI=mongodb://localhost:27017/privacy-analyzer
```
Install MongoDB Community Edition from https://www.mongodb.com/try/download/community

**MongoDB Atlas (cloud):**
```
MONGODB_URI=mongodb+srv://username:password@cluster0.xxxxx.mongodb.net/privacy-analyzer
```

### Chrome Extension Setup

1. Open Chrome → `chrome://extensions/`
2. Enable **Developer mode** (top right toggle)
3. Click **Load unpacked**
4. Select the `Chrome Extension/` folder (the one containing `manifest.json`)
5. The extension icon appears in your toolbar

---

## API Reference

### Authentication

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | None | Create account |
| POST | `/api/auth/login` | None | Login, receive JWT |
| GET | `/api/auth/me` | Bearer | Get own profile |

### Analysis

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/analyze` | None | Submit page analysis |

### Websites

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/websites/lookup` | None | Batch lookup (`{ domains: [up to 20 hostnames] }`); returns only known records |
| GET | `/api/websites/:domain` | None | Get website data + risk score |
| GET | `/api/websites/:domain/reviews` | None | Get reviews |
| GET | `/api/websites/:domain/reports/summary` | None | Get report count |
| POST | `/api/websites/:domain/reviews` | Bearer | Submit review |
| POST | `/api/websites/:domain/reports` | Bearer | Submit report |
| PUT | `/api/reviews/:id` | Bearer | Update own review |
| DELETE | `/api/reviews/:id` | Bearer | Delete own review |

### Admin (ADMIN role required)

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/admin/statistics` | Dashboard stats |
| GET | `/api/admin/reports` | List all reports (filterable) |
| PATCH | `/api/admin/reports/:id` | Update report status |
| DELETE | `/api/admin/reports/:id` | Delete report |
| GET | `/api/admin/reviews` | List all reviews |
| DELETE | `/api/admin/reviews/:id` | Remove review (soft delete) |
| GET | `/api/admin/websites` | List all websites |
| PATCH | `/api/admin/websites/:id` | Blacklist/mark risky |
| GET | `/api/admin/insights` | Analytics data |

---

## Risk Scoring Formula

```
Base score: 50 points

HTTPS enabled:        +20  |  HTTPS disabled:     -20
Per tracker:           -4  (max -28)
Cookies > 20:         -10  |  Cookies > 10:        -5
Per security header:   +4  (max +16, 4 headers)
Per suspicious signal: -8  (max -24)
Community rating ≥4:   +5  |  rating <2:          -15  |  rating 2-3:  -8
Per report:            -5  (max -20)
Blacklisted:          → forced to 0

Risk Level:
  80-100  = LOW
  60-79   = MODERATE
  40-59   = HIGH
  0-39    = CRITICAL
```

---

## Security Measures

| Measure | Implementation |
|---|---|
| Password hashing | bcryptjs, 12 salt rounds |
| Authentication | JWT, 1-day expiry |
| Authorization | RBAC middleware (`requireRole('ADMIN')`) |
| CORS | Configured via `CLIENT_ORIGIN` env var |
| Security headers | Helmet.js |
| Rate limiting | 100 req/15min global, 10/15min auth, 5/10min reviews, 30/10min analyze, 60/10min lookup |
| Input validation | express-validator on all POST/PATCH endpoints (including admin PATCH routes) |
| Request size limit | 10KB body limit |
| Error messages | Generic messages in production (no stack traces) |
| SQL/NoSQL injection | Mongoose parameterized queries |
| User enumeration | Same error message for wrong email and wrong password |

---

## What Data We Collect

Only minimal, hostname-level privacy signals leave your browser. Full URLs, paths, query strings, cookie values, and browsing history tied to your account are **never** sent by the extension's automatic analysis. You can pause automatic sending at any time with the **Analyze automatically** toggle in the popup.

| Field | Sent to Server | Purpose |
|---|---|---|
| `hostname` | Yes (e.g. `example.com`) | Identify the website domain to store/fetch its shared risk score (no path or query string) |
| `httpsEnabled` | Yes | Check whether the connection uses HTTPS |
| `cookieCount` | Yes | Count of JS-accessible first-party cookies (names and values are not read or sent) |
| `trackerCount` | Yes | Count of matched `<script src>` / `<iframe src>` tracker patterns |
| `trackerCategories` | Yes | Per-category counts (analytics, advertising, social, fingerprinting, marketing) |
| `securityHeaders` | Yes (currently all `unknown`) | Placeholder for response security header statuses; does not currently affect the score |
| `suspiciousSignals` | Yes | Hostname-only heuristic flags (e.g. suspicious TLD, IP hostname, punycode) |
| `reporterId` | Yes (anonymous UUID) | Random ID stored in `chrome.storage.local` to cap per-reporter duplicates in aggregation; never linked to user email/account |
| External link hostnames (`domains`) | Yes (up to 20 unique hostnames per page load, in one `POST /api/websites/lookup` request) | Fetch minimal risk badges (`riskLevel`, `privacyScore`, `communityRating`) for external links; completely off when **Analyze automatically** is toggled off |
| Full URL / path / query string | No | Never sent by the extension during automatic analysis or status lookups |
| Cookie names & values | No | Never sent; only the count is calculated locally |
| JWT & user account | Only when logged in | Sent as `Authorization: Bearer <token>` only for authenticated actions (reviews, reports, admin) |

### Why `manifest.json` Requests These Permissions

- `storage`: Stores your JWT session, anonymous `reporterId`, and the **Analyze automatically** toggle locally in `chrome.storage.local`.
- `tabs`: Reads the active tab's hostname when you open the popup and updates the toolbar badge when you switch tabs.
- `activeTab`: Allows the popup to interact with the currently active tab when clicked.
- `<all_urls>` (`host_permissions`): Needed so the content script runs on websites you visit and the background service worker can call the configured backend API. (`scripting` was removed because it is unused.)

---

## Known Limitations

- **Static tracker list:** Tracker detection matches only a static list of visible `<script src>` and `<iframe src>` patterns; dynamically-loaded or `fetch()`-based trackers are missed.
- **Heuristic weights:** Risk score weights in `riskEngine.js` are hand-tuned heuristics, not ML-derived or threat-intelligence verdicts.
- **Security headers not yet inspected:** Security headers are not yet inspected; the extension reports them as unknown and they do not affect the score.
- **Browser API restrictions:** HttpOnly cookies and response headers cannot be read from content scripts.
- **Community reports can be false positives:** Crowdsourced reports may include inaccurate or malicious submissions.
- **`reporterId` bypass:** Clients can bypass per-reporter dedup by omitting or rotating `reporterId`; the IP rate limit and the 20-snapshot median reduce, but do not eliminate, score poisoning.
- **In-memory cache:** Analysis cache is cleared on server restart (Redis recommended for multi-instance production).
- **Free-tier cold starts:** When deployed on Render's free tier, the backend sleeps when idle and the first request after inactivity may take several seconds.

---

## Future Enhancements

- ML-based risk prediction using historical patterns
- External threat intelligence integration (VirusTotal API, Google Safe Browsing)
- Browser extension support for Firefox
- Redis-based distributed caching
- Email verification for user accounts
- Website history timeline (reputation over time)
- Advanced tracker database with more patterns
- Web dashboard (separate from the extension admin panel)
- Moderator role for community-based review management

---

## Project Structure

```
Chrome Extension/
├── manifest.json          ← Extension configuration
├── background.js          ← Service worker (API proxy, badge updates)
├── content.js             ← Page analysis content script
├── popup/
│   ├── popup.html         ← Tabbed popup UI
│   ├── popup.css          ← Dark theme styles
│   └── popup.js           ← Popup controller
├── admin/
│   ├── admin.html         ← Admin dashboard
│   ├── admin.css          ← Dashboard styles
│   └── admin.js           ← Admin controller
├── utils/
│   ├── apiClient.js       ← Centralized API URL config
│   └── trackerPatterns.js ← Tracker pattern library
├── styles/
│   └── content.css        ← Injected page styles (badges, overlays)
├── icons/                 ← Extension icons
└── backend/
    ├── app.js             ← Express app factory
    ├── server.js          ← Entry point
    ├── seed.js            ← Admin user seeder
    ├── .env.example       ← Environment template
    └── src/
        ├── config/        ← db.js, env.js
        ├── controllers/   ← auth, website, review, report, admin
        ├── middleware/    ← auth, errorHandler, rateLimiter
        ├── models/        ← User, Website, Review, Report, WebsiteAnalysis
        ├── routes/        ← auth, websites, admin
        ├── services/      ← riskEngine, analysisCache
        ├── utils/         ← logger, response
        └── validators/    ← auth, review, report
```
