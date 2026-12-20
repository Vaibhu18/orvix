import { Server } from "socket.io";
import { verifyToken } from "../utils/jwt.js";
import { User } from "../models/User.js";
import { Conversation } from "../models/Conversation.js";
import { env } from "../config/env.js";
import { addUserSocket, removeUserSocket, getOnlineUserIds } from "./presence.js";
import { registerChatHandlers } from "./chatHandlers.js";
import { registerCallHandlers } from "./callHandlers.js";

function parseCookieHeader(cookieHeader = "") {
  return cookieHeader.split(";").reduce((acc, pair) => {
    const idx = pair.indexOf("=");
    if (idx === -1) return acc;
    const key = pair.slice(0, idx).trim();
    const val = decodeURIComponent(pair.slice(idx + 1).trim());
    acc[key] = val;
    return acc;
  }, {});
}

export function initSocketServer(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: env.frontendOrigins,
      credentials: true,
      methods: ["GET", "POST"],
    },
    pingTimeout: 30000,
    pingInterval: 25000,
    transports: ["websocket", "polling"],
  });

  // Authenticate every Socket.IO connection via JWT (auth token or HTTP-only cookie)
  io.use(async (socket, next) => {
    try {
      let token = socket.handshake.auth?.token;
      if (!token && socket.handshake.headers?.authorization?.startsWith("Bearer ")) {
        token = socket.handshake.headers.authorization.slice(7).trim();
      }
      if (!token && socket.handshake.headers?.cookie) {
        const cookies = parseCookieHeader(socket.handshake.headers.cookie);
        token = cookies.wa_token;
      }
      if (!token) return next(new Error("Authentication required"));

      const decoded = verifyToken(token);
      const user = await User.findById(decoded.id).select("name email avatar privacy");
      if (!user) return next(new Error("User not found"));

      socket.user = user;
      next();
    } catch {
      next(new Error("Invalid authentication token"));
    }
  });

  io.on("connection", async (socket) => {
    const userId = socket.user._id.toString();
    socket.join(`user:${userId}`);

    // Join all conversations this user belongs to
    try {
      const convs = await Conversation.find({ participants: socket.user._id })
        .select("_id")
        .lean();
      convs.forEach((c) => socket.join(`conv:${c._id.toString()}`));
    } catch (err) {
      console.error("[Socket] Failed to join conversation rooms:", err.message);
    }

    const becameOnline = addUserSocket(userId, socket.id);
    if (becameOnline) {
      await User.findByIdAndUpdate(userId, { isOnline: true });
      if (socket.user.privacy?.lastSeen !== "nobody") {
        io.emit("presence:update", {
          userId,
          isOnline: true,
          lastSeen: new Date(),
        });
      }
    }

    // Send snapshot of currently online users (excluding those who hid lastSeen)
    const onlineIds = getOnlineUserIds();
    const visibleOnline = await User.find({
      _id: { $in: onlineIds },
      "privacy.lastSeen": { $ne: "nobody" },
    })
      .select("_id")
      .lean();
    socket.emit("presence:snapshot", {
      onlineUserIds: visibleOnline.map((u) => u._id.toString()),
    });

    registerChatHandlers(io, socket);
    registerCallHandlers(io, socket);

    socket.on("disconnect", async () => {
      const wentOffline = removeUserSocket(userId, socket.id);
      if (wentOffline) {
        const lastSeen = new Date();
        await User.findByIdAndUpdate(userId, { isOnline: false, lastSeen });
        if (socket.user.privacy?.lastSeen !== "nobody") {
          io.emit("presence:update", {
            userId,
            isOnline: false,
            lastSeen,
          });
        }
      }
    });
  });

  return io;
}
