import dotenv from "dotenv";
dotenv.config();

const parseOrigins = (value) => {
  if (!value) return ["http://localhost:5173"];
  return value
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
};

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  isProd: process.env.NODE_ENV === "production",
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/orvix",
  frontendOrigins: parseOrigins(process.env.FRONTEND_URL),
  jwtSecret: process.env.JWT_SECRET || "dev_only_secret_change_in_production",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || "",
    apiKey: process.env.CLOUDINARY_API_KEY || "",
    apiSecret: process.env.CLOUDINARY_API_SECRET || "",
  },
  webrtc: {
    stunUrls: (process.env.STUN_URLS || "stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    turnUrl: process.env.TURN_URL || "",
    turnUsername: process.env.TURN_USERNAME || "",
    turnCredential: process.env.TURN_CREDENTIAL || "",
  },
  statusCleanupCron: process.env.STATUS_CLEANUP_CRON || "*/30 * * * *",
};
