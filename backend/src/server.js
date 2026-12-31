import http from "http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";

import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { initSocketServer } from "./socket/index.js";
import { startStatusCleanupJob } from "./jobs/statusCleanup.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";

import authRoutes from "./routes/authRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import conversationRoutes from "./routes/conversationRoutes.js";
import messageRoutes from "./routes/messageRoutes.js";
import statusRoutes from "./routes/statusRoutes.js";
import callRoutes from "./routes/callRoutes.js";

const app = express();
const httpServer = http.createServer(app);

// Trust Render's reverse proxy for secure cookies & rate limiting
app.set("trust proxy", 1);

// Security & performance middleware
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);
app.use(compression());
app.use(
  cors((req, callback) => {
    const origin = req.headers.origin;
    const host = (req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
    const normalized = origin ? origin.replace(/\/+$/, "") : "";
    let isSameHost = false;
    if (normalized && host) {
      try {
        isSameHost = new URL(normalized).host === host;
      } catch {
        isSameHost = false;
      }
    }

    const allowed =
      !origin ||
      isSameHost ||
      env.frontendOrigins.includes(normalized) ||
      !env.isProd;

    callback(allowed ? null : new Error(`CORS blocked for origin: ${origin}`), {
      origin: allowed,
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    });
  })
);
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use(cookieParser());

// Basic rate limiting for API protection
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === "/health",
});
app.use("/api", apiLimiter);

// Render cold-start friendly health check endpoint
app.get("/api/health", (_req, res) => {
  const dbStateMap = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  };
  res.status(200).json({
    status: "ok",
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    database: dbStateMap[mongoose.connection.readyState] || "unknown",
    environment: env.nodeEnv,
  });
});

app.get("/", (_req, res) => {
  res.json({
    service: "Orvix API",
    health: "/api/health",
  });
});

// Mount API routes
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/conversations", conversationRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/statuses", statusRoutes);
app.use("/api/calls", callRoutes);

// Error handlers
app.use(notFoundHandler);
app.use(errorHandler);

// Initialize Socket.IO
const io = initSocketServer(httpServer);
app.set("io", io);

// Start server after connecting to MongoDB
async function start() {
  try {
    await connectDB();
    startStatusCleanupJob(io);

    httpServer.listen(env.port, "0.0.0.0", () => {
      console.log(`[Server] Running on port ${env.port} (${env.nodeEnv})`);
      console.log(`[Server] Allowed CORS origins:`, env.frontendOrigins);
    });
  } catch (err) {
    console.error("[Server] Failed to start:", err);
    process.exit(1);
  }
}

start();

// Graceful shutdown
function shutdown(signal) {
  console.log(`[Server] ${signal} received. Closing gracefully...`);
  httpServer.close(async () => {
    await mongoose.connection.close();
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
