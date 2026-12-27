# Deploying the Backend (Render Free Tier + MongoDB Atlas)

This guide covers deploying the API service only. **Do not commit real secrets** to the repository.

## 1. MongoDB Atlas Setup

1. Create a free M0 cluster in MongoDB Atlas.
2. Create a database user with read/write access to your database.
3. Under **Network Access**, allow connections from your Render service (or `0.0.0.0/0` if using dynamic egress IPs on the free tier).
4. Copy the connection string (`mongodb+srv://...`) for `MONGODB_URI`.
   > **Database name required:** Include an explicit database name between the host and `?`, for example `mongodb+srv://<user>:<password>@<host>/<database-name>?retryWrites=true&w=majority`, and ensure the Atlas database user has read/write permission on that same database. Otherwise the app defaults to the `test` database and fails with `"user is not allowed to do action [find] on [test.websites]"`.

## 2. Render Web Service Setup

1. Create a new **Web Service** on Render connected to this repository.
2. Set **Root Directory** to `backend`.
3. Set **Runtime** to `Node` (Node 22+) or `Docker` (uses `backend/Dockerfile`).
4. For Node runtime:
   - **Build Command**: `npm ci --omit=dev`
   - **Start Command**: `npm start`
5. Set **Health Check Path** to:
   - `/api/health`
6. Note that Render free-tier services sleep after inactivity and experience cold starts on the next request.

## 3. Environment Variables (names only — set values in Render dashboard)

- `MONGODB_URI`
- `JWT_SECRET`
- `JWT_EXPIRES_IN`
- `CLIENT_ORIGIN=chrome-extension://<id>`
- `NODE_ENV=production`

> **Important:** In production mode, `CLIENT_ORIGIN` must match your Chrome extension's origin (`chrome-extension://<id>` from `chrome://extensions/`). If it is left as `*`, unset, or mismatched, the live API will reject browser requests from the extension via CORS.

## 4. Point the Chrome Extension to the Live API

1. Open `extension-config.js` in the repository root.
2. Update `EXTENSION_CONFIG.API_BASE` to your Render service URL ending with `/api`:
   ```js
   const EXTENSION_CONFIG = {
     API_BASE: 'https://<your-service-name>.onrender.com/api',
   };
   ```
3. Reload the extension in `chrome://extensions/`.
