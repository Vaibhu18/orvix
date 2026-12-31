import crypto from "crypto";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import { User } from "../models/User.js";
import { env } from "../config/env.js";
import { signToken, setAuthCookie, clearAuthCookie } from "../utils/jwt.js";

const googleClient = new OAuth2Client(env.googleClientId || undefined);
const MOBILE_OAUTH_STATE_PURPOSE = "mobile-google-oauth";
const MOBILE_CLAIM_TTL_MS = 2 * 60 * 1000;
const MOBILE_CLAIM_MAX_ENTRIES = 500;
const pendingMobileAuthClaims = new Map(); // claimKey (sha256) -> { token, error, expiresAt }

function prunePendingMobileAuthClaims() {
  const now = Date.now();
  for (const [key, entry] of pendingMobileAuthClaims.entries()) {
    if (!entry || entry.expiresAt <= now) {
      pendingMobileAuthClaims.delete(key);
    }
  }
  while (pendingMobileAuthClaims.size >= MOBILE_CLAIM_MAX_ENTRIES) {
    const oldestKey = pendingMobileAuthClaims.keys().next().value;
    if (!oldestKey) break;
    pendingMobileAuthClaims.delete(oldestKey);
  }
}

function hashPollSecret(pollSecret) {
  return crypto.createHash("sha256").update(String(pollSecret)).digest("hex");
}

function storePendingMobileClaim(claimKey, payload) {
  if (!claimKey) return;
  prunePendingMobileAuthClaims();
  pendingMobileAuthClaims.set(claimKey, {
    ...payload,
    expiresAt: Date.now() + MOBILE_CLAIM_TTL_MS,
  });
}

function isAllowedMobileReturnUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return false;
  if (/[\s\u0000-\u001f]/.test(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === "orvix:" || protocol === "exp:" || protocol === "exps:") {
      return true;
    }
    if (
      (protocol === "http:" || protocol === "https:") &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function appendQueryParams(baseUrl, params = {}) {
  const url = new URL(baseUrl);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  });
  return url.toString();
}

function getMobileCallbackUrl(req) {
  if (process.env.GOOGLE_MOBILE_CALLBACK_URL) {
    return process.env.GOOGLE_MOBILE_CALLBACK_URL.trim().replace(/\/+$/, "");
  }
  const proto = (req.get("x-forwarded-proto") || req.protocol || "https")
    .split(",")[0]
    .trim();
  const host = (req.get("x-forwarded-host") || req.get("host") || "").split(",")[0].trim();
  return `${proto}://${host}/api/auth/google/mobile/callback`;
}

async function fetchGoogleProfileFromAccessToken(accessToken) {
  const response = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    throw Object.assign(new Error("Invalid Google access token."), { statusCode: 401 });
  }
  const info = await response.json();
  if (!info?.sub || !info?.email) {
    throw Object.assign(new Error("Incomplete Google user profile."), { statusCode: 401 });
  }
  return {
    googleId: info.sub,
    email: info.email.toLowerCase(),
    name: info.name || info.email.split("@")[0],
    avatar: info.picture || "",
  };
}

async function upsertGoogleUser(googleProfile) {
  let user = await User.findOne({
    $or: [{ googleId: googleProfile.googleId }, { email: googleProfile.email }],
  });

  let isNewUser = false;

  if (!user) {
    user = await User.create({
      googleId: googleProfile.googleId,
      name: googleProfile.name,
      email: googleProfile.email,
      avatar: googleProfile.avatar,
      isOnline: true,
      lastSeen: new Date(),
    });
    isNewUser = true;
  } else {
    if (!user.googleId) {
      user.googleId = googleProfile.googleId;
    }
    if (!user.avatar && googleProfile.avatar) {
      user.avatar = googleProfile.avatar;
    }
    user.isOnline = true;
    user.lastSeen = new Date();
    await user.save();
  }

  return { user, isNewUser };
}

/**
 * POST /api/auth/google
 * Accepts either:
 *  - { credential } (Google Identity Services ID token from <GoogleLogin />)
 *  - { accessToken } (Google OAuth2 access token from useGoogleLogin())
 */
export async function googleAuth(req, res, next) {
  try {
    const { credential, accessToken } = req.body;

    if (!credential && !accessToken) {
      return res.status(400).json({ message: "Google credential or access token is required." });
    }

    let googleProfile = null;

    if (credential) {
      const verifyOptions = { idToken: credential };
      if (env.googleClientId) {
        verifyOptions.audience = env.googleClientId;
      }
      const ticket = await googleClient.verifyIdToken(verifyOptions);
      const payload = ticket.getPayload();
      if (!payload || !payload.email) {
        return res.status(401).json({ message: "Invalid Google ID token payload." });
      }
      googleProfile = {
        googleId: payload.sub,
        email: payload.email.toLowerCase(),
        name: payload.name || payload.email.split("@")[0],
        avatar: payload.picture || "",
      };
    } else if (accessToken) {
      googleProfile = await fetchGoogleProfileFromAccessToken(accessToken);
    }

    const { user, isNewUser } = await upsertGoogleUser(googleProfile);
    const token = signToken(user._id);
    setAuthCookie(res, token);

    res.status(isNewUser ? 201 : 200).json({
      token,
      user,
      isNewUser,
    });
  } catch (err) {
    console.error("[GoogleAuth] Error:", err.message);
    if (err.statusCode === 401) {
      return res.status(401).json({ message: err.message });
    }
    if (err.message?.includes("Token used too late") || err.message?.includes("Invalid token")) {
      return res.status(401).json({ message: "Google sign-in token expired or invalid. Please try again." });
    }
    next(err);
  }
}

/**
 * GET /api/auth/google/mobile/start?returnUrl=...
 * Starts Google OAuth 2.0 using the backend Web Client ID and an HTTPS callback
 * so Expo Go and mobile clients do not need SHA-1 or native Android/iOS client IDs.
 */
export function startMobileGoogleAuth(req, res) {
  const { returnUrl, claimKey } = req.query;

  if (!env.googleClientId) {
    return res.status(500).send("GOOGLE_CLIENT_ID is not configured on the backend.");
  }

  if (!isAllowedMobileReturnUrl(returnUrl)) {
    return res.status(400).send("Invalid or disallowed returnUrl.");
  }

  const safeClaimKey =
    typeof claimKey === "string" && /^[a-f0-9]{64}$/i.test(claimKey)
      ? claimKey.toLowerCase()
      : "";

  const state = jwt.sign(
    {
      purpose: MOBILE_OAUTH_STATE_PURPOSE,
      returnUrl,
      claimKey: safeClaimKey,
      nonce: crypto.randomBytes(12).toString("hex"),
    },
    env.jwtSecret,
    { expiresIn: "10m" }
  );

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", env.googleClientId);
  authUrl.searchParams.set("redirect_uri", getMobileCallbackUrl(req));
  authUrl.searchParams.set("response_type", "token");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("prompt", "select_account");
  authUrl.searchParams.set("state", state);

  return res.redirect(authUrl.toString());
}

/**
 * GET /api/auth/google/mobile/callback
 * Serves a minimal page that reads #access_token and #state from the URL fragment,
 * exchanges them via POST /api/auth/google/mobile/exchange, and redirects back to the app.
 */
export function mobileGoogleAuthCallback(_req, res) {
  const nonce = crypto.randomBytes(16).toString("base64");
  res.setHeader(
    "Content-Security-Policy",
    `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'`
  );
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "text/html; charset=utf-8");

  return res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Orvix Sign-In</title>
  <style nonce="${nonce}">
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #0d0d10;
      color: #f4f4f5;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      padding: 24px;
      text-align: center;
    }
    .card {
      max-width: 360px;
      width: 100%;
      background: #16161b;
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 16px;
      padding: 28px 24px;
    }
    h1 { font-size: 19px; margin: 0 0 8px; }
    p { font-size: 14px; color: #8f9099; margin: 0 0 18px; line-height: 1.45; }
    a.btn {
      display: none;
      background: #0088f8;
      color: #fff;
      text-decoration: none;
      font-weight: 600;
      padding: 12px 20px;
      border-radius: 999px;
      font-size: 14px;
    }
  </style>
</head>
<body>
  <div class="card">
    <h1 id="title">Finishing sign-in...</h1>
    <p id="message">Returning you to Orvix.</p>
    <a id="openBtn" class="btn" href="#">Open Orvix</a>
  </div>
  <script nonce="${nonce}">
    (async function () {
      var titleEl = document.getElementById("title");
      var msgEl = document.getElementById("message");
      var btnEl = document.getElementById("openBtn");
      var hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      var queryParams = new URLSearchParams(window.location.search);
      var accessToken = hashParams.get("access_token");
      var state = hashParams.get("state") || queryParams.get("state") || "";
      var oauthError = hashParams.get("error") || queryParams.get("error");

      function showRedirect(url, heading, detail) {
        if (heading) titleEl.textContent = heading;
        if (detail) msgEl.textContent = detail;
        if (url) {
          btnEl.href = url;
          btnEl.style.display = "inline-block";
          window.location.replace(url);
        }
      }

      try {
        var resp = await fetch("/api/auth/google/mobile/exchange", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            accessToken: accessToken || "",
            state: state,
            error: oauthError || ""
          })
        });
        var data = await resp.json().catch(function () { return {}; });
        if (data.redirectUrl) {
          showRedirect(
            data.redirectUrl,
            resp.ok ? "Signed in!" : "Sign-in cancelled",
            resp.ok
              ? "Returning you to Orvix. If it does not open automatically, tap below or close this tab."
              : (data.message || "Close this tab to return to Orvix.")
          );
          return;
        }
        titleEl.textContent = "Sign-in failed";
        msgEl.textContent = data.message || "Please return to Orvix and try again.";
      } catch (err) {
        titleEl.textContent = "Connection error";
        msgEl.textContent = "Could not complete sign-in. Please return to Orvix and try again.";
      }
    })();
  </script>
</body>
</html>`);
}

/**
 * POST /api/auth/google/mobile/exchange
 * Verifies signed mobile OAuth state + Google access token and returns a safe app redirect URL.
 */
export async function exchangeMobileGoogleAuth(req, res) {
  const { accessToken, state, error } = req.body || {};

  let decodedState;
  try {
    decodedState = jwt.verify(state, env.jwtSecret);
  } catch {
    return res.status(400).json({ message: "Sign-in session expired or invalid. Please try again." });
  }

  if (
    decodedState?.purpose !== MOBILE_OAUTH_STATE_PURPOSE ||
    !isAllowedMobileReturnUrl(decodedState?.returnUrl)
  ) {
    return res.status(400).json({ message: "Invalid mobile OAuth return URL." });
  }

  const returnUrl = decodedState.returnUrl;
  const claimKey = decodedState.claimKey || "";

  if (error) {
    const errMsg =
      error === "access_denied" ? "Google sign-in was cancelled." : String(error);
    storePendingMobileClaim(claimKey, { error: errMsg });
    return res.status(400).json({
      message: errMsg,
      redirectUrl: appendQueryParams(returnUrl, { error: errMsg }),
    });
  }

  if (!accessToken) {
    const errMsg = "Missing Google access token.";
    storePendingMobileClaim(claimKey, { error: errMsg });
    return res.status(400).json({
      message: errMsg,
      redirectUrl: appendQueryParams(returnUrl, { error: errMsg }),
    });
  }

  try {
    const googleProfile = await fetchGoogleProfileFromAccessToken(accessToken);
    const { user } = await upsertGoogleUser(googleProfile);
    const token = signToken(user._id);
    storePendingMobileClaim(claimKey, { token });

    return res.status(200).json({
      redirectUrl: appendQueryParams(returnUrl, { token }),
    });
  } catch (err) {
    console.error("[MobileGoogleAuth] Exchange error:", err.message);
    const msg = err.message || "Google sign-in failed.";
    storePendingMobileClaim(claimKey, { error: msg });
    return res.status(err.statusCode || 500).json({
      message: msg,
      redirectUrl: appendQueryParams(returnUrl, { error: msg }),
    });
  }
}

/**
 * POST /api/auth/google/mobile/claim
 * One-time retrieval of the completed mobile OAuth token using the client's pollSecret.
 */
export function claimMobileGoogleAuth(req, res) {
  const { pollSecret } = req.body || {};
  if (typeof pollSecret !== "string" || pollSecret.length < 32) {
    return res.status(400).json({ message: "Invalid pollSecret." });
  }

  prunePendingMobileAuthClaims();
  const key = hashPollSecret(pollSecret);
  const entry = pendingMobileAuthClaims.get(key);

  if (!entry) {
    return res.status(202).json({ pending: true });
  }

  // One-time use: immediately remove from memory before responding
  pendingMobileAuthClaims.delete(key);

  if (entry.error) {
    return res.status(200).json({ error: entry.error });
  }

  return res.status(200).json({ token: entry.token });
}

/**
 * GET /api/auth/me
 */
export async function getMe(req, res) {
  res.json({ user: req.user });
}

/**
 * POST /api/auth/logout
 */
export async function logout(req, res, next) {
  try {
    if (req.user?._id) {
      await User.findByIdAndUpdate(req.user._id, {
        isOnline: false,
        lastSeen: new Date(),
      });
    }
    clearAuthCookie(res);
    res.json({ message: "Logged out successfully" });
  } catch (err) {
    next(err);
  }
}
