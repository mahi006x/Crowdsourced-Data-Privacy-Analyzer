# Crowdsourced Data Privacy & Website Risk Analyzer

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
    B --> C[content.js - Privacy Analysis]
    B --> D[Background Service Worker]
    B --> E[Popup UI]
    B --> F[Admin Panel]
    D --> G[Express REST API - localhost:3000]
    G --> H[MongoDB]
    G --> I[Risk Engine]
    G --> J[Analysis Cache]
    G --> K[JWT Auth + RBAC]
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
| Authentication | JWT, 7-day expiry |
| Authorization | RBAC middleware (`requireRole('ADMIN')`) |
| CORS | Configured via `CLIENT_ORIGIN` env var |
| Security headers | Helmet.js |
| Rate limiting | 100 req/15min global, 10/15min auth, 5/10min reviews |
| Input validation | express-validator on all POST/PATCH endpoints |
| Request size limit | 10KB body limit |
| Error messages | Generic messages in production (no stack traces) |
| SQL/NoSQL injection | Mongoose parameterized queries |
| User enumeration | Same error message for wrong email and wrong password |

---

## Limitations

- **Browser security restricts** what content scripts can access:
  - HttpOnly cookies cannot be read
  - Response headers are not accessible from JS
  - Dynamically-injected trackers (via `fetch()`) are not detected
- Tracker detection matches only visible `<script src>` and `<iframe src>` attributes
- Security headers are not yet inspected; the extension reports them as unknown and they do not affect the score.
- Analysis cache is in-memory — cleared on server restart (Redis recommended for production)
- Community data can contain false positives from malicious reporters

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
