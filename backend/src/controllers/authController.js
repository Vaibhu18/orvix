import { OAuth2Client } from "google-auth-library";
import { User } from "../models/User.js";
import { env } from "../config/env.js";
import { signToken, setAuthCookie, clearAuthCookie } from "../utils/jwt.js";

const googleClient = new OAuth2Client(env.googleClientId || undefined);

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
      const response = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!response.ok) {
        return res.status(401).json({ message: "Invalid Google access token." });
      }
      const info = await response.json();
      if (!info?.sub || !info?.email) {
        return res.status(401).json({ message: "Incomplete Google user profile." });
      }
      googleProfile = {
        googleId: info.sub,
        email: info.email.toLowerCase(),
        name: info.name || info.email.split("@")[0],
        avatar: info.picture || "",
      };
    }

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
      // Backfill googleId or avatar if missing (don't overwrite user's custom uploaded avatar)
      let changed = false;
      if (!user.googleId) {
        user.googleId = googleProfile.googleId;
        changed = true;
      }
      if (!user.avatar && googleProfile.avatar) {
        user.avatar = googleProfile.avatar;
        changed = true;
      }
      user.isOnline = true;
      user.lastSeen = new Date();
      await user.save();
    }

    const token = signToken(user._id);
    setAuthCookie(res, token);

    res.status(isNewUser ? 201 : 200).json({
      token,
      user,
      isNewUser,
    });
  } catch (err) {
    console.error("[GoogleAuth] Error:", err.message);
    if (err.message?.includes("Token used too late") || err.message?.includes("Invalid token")) {
      return res.status(401).json({ message: "Google sign-in token expired or invalid. Please try again." });
    }
    next(err);
  }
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
