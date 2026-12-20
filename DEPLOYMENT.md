# Orvix — Deployment & Setup Guide

## Architecture
- **Frontend:** React (Vite 8) + Tailwind CSS v4 + shadcn/ui + Zustand + Socket.IO Client + WebRTC → **Vercel**
- **Backend:** Node.js (ES Modules) + Express 5 + Mongoose 9 + Socket.IO + Cloudinary + `node-cron` → **Render**
- **Database:** MongoDB Atlas
- **Media Storage:** Cloudinary
- **Auth:** Google OAuth 2.0 (`@react-oauth/google` + `google-auth-library` + JWT HTTP-only cookies & Bearer token)

---

## 1. Local Development

### Prerequisites
- Node.js `>= 18`
- MongoDB Atlas URI (or local MongoDB instance)
- Google Cloud OAuth 2.0 Web Client ID
- Cloudinary account

### Environment Setup
```bash
# Backend
cp backend/.env.example backend/.env
# Fill in MONGODB_URI, JWT_SECRET, GOOGLE_CLIENT_ID, CLOUDINARY_*

# Frontend
cp frontend/.env.example frontend/.env
# Fill in VITE_GOOGLE_CLIENT_ID (must match backend GOOGLE_CLIENT_ID)
```

### Run Locally
```bash
# Terminal 1 — Backend (http://localhost:5000)
cd backend
npm run dev

# Terminal 2 — Frontend (http://localhost:5173)
cd frontend
npm run dev
```

---

## 2. Google OAuth 2.0 Configuration
1. Open [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services → Credentials**.
2. Create an **OAuth 2.0 Client ID** (Application type: **Web application**).
3. Under **Authorized JavaScript origins**, add:
   - `http://localhost:5173` (local dev)
   - `https://<your-vercel-app>.vercel.app` (production)
4. Copy the Client ID into:
   - Backend env: `GOOGLE_CLIENT_ID`
   - Frontend env: `VITE_GOOGLE_CLIENT_ID`

---

## 3. Deploy Backend on Render
1. Push your repository to GitHub/GitLab.
2. In Render Dashboard → **New + → Web Service**.
3. Configure:
   - **Root Directory:** `backend`
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. Add Environment Variables:
   - `NODE_ENV=production`
   - `PORT=5000` (Render overrides automatically via `process.env.PORT`)
   - `MONGODB_URI=<your-atlas-connection-string>`
   - `FRONTEND_URL=https://<your-vercel-app>.vercel.app` (comma-separate multiple origins if needed)
   - `JWT_SECRET=<strong-random-64-char-secret>`
   - `JWT_EXPIRES_IN=7d`
   - `GOOGLE_CLIENT_ID=<your-google-client-id>`
   - `CLOUDINARY_CLOUD_NAME=<cloud-name>`
   - `CLOUDINARY_API_KEY=<api-key>`
   - `CLOUDINARY_API_SECRET=<api-secret>`
   - `STUN_URLS=stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302`
   - Optional TURN (recommended for reliable calling across symmetric NATs/corporate Wi-Fi):
     - `TURN_URL=turn:global.relay.metered.ca:80`
     - `TURN_USERNAME=<turn-username>`
     - `TURN_CREDENTIAL=<turn-credential>`
5. **WebSocket Note:** Render Web Services support Socket.IO WebSockets natively over HTTPS (`wss://`). The backend sets `trust proxy: 1` for secure `SameSite=None; Secure` cookies across domains.
6. Verify deployment by opening `https://<your-render-service>.onrender.com/api/health`.

---

## 4. Deploy Frontend on Vercel
1. In Vercel Dashboard → **Add New → Project** and select your repo.
2. Configure:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Add Environment Variables:
   - `VITE_API_URL=https://<your-render-service>.onrender.com/api`
   - `VITE_SOCKET_URL=https://<your-render-service>.onrender.com`
   - `VITE_GOOGLE_CLIENT_ID=<your-google-client-id>`
   - Optional fallback ICE vars (`VITE_STUN_URLS`, `VITE_TURN_URL`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL`).
4. `frontend/vercel.json` is already included for SPA routing rewrites and `Cross-Origin-Opener-Policy: same-origin-allow-popups` (required for Google OAuth popup sign-in).
5. After Vercel assigns your production URL, **go back to Render and Google Cloud Console** and confirm your exact `https://<your-vercel-app>.vercel.app` origin is listed in:
   - Render `FRONTEND_URL`
   - Google Cloud Console **Authorized JavaScript origins**

---

## 5. Free-Tier Tips
- **Render cold starts:** Use a free uptime ping service (e.g. UptimeRobot / Cron-job.org) hitting `https://<your-render-service>.onrender.com/api/health` every 14 minutes if you want instant wakes.
- **Status auto-deletion:** Both a `node-cron` job (`STATUS_CLEANUP_CRON`, default every 30 min) and a MongoDB TTL index on `Status.expiresAt` (+15 min safety buffer so Cloudinary cleanup always runs first) guarantee 24-hour status expiration.
- **MongoDB Atlas Network Access:** Whitelist `0.0.0.0/0` (or Render outbound IPs) so Render can connect to MongoDB Atlas.
