import { verifyToken } from "../utils/jwt.js";
import { User } from "../models/User.js";

export function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies?.wa_token) {
    return req.cookies.wa_token;
  }
  return null;
}

export async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ message: "Authentication required" });
    }
    const decoded = verifyToken(token);
    const user = await User.findById(decoded.id).select("-__v");
    if (!user) {
      return res.status(401).json({ message: "User account no longer exists" });
    }
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired session token" });
  }
}
