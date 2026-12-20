import { Conversation } from "../models/Conversation.js";
import { Message } from "../models/Message.js";
import { User } from "../models/User.js";

export function registerChatHandlers(io, socket) {
  const userId = socket.user._id.toString();

  /**
   * Join a specific conversation room (e.g. when newly created or selected).
   */
  socket.on("conversation:join", async (conversationId) => {
    if (!conversationId) return;
    const conv = await Conversation.exists({
      _id: conversationId,
      participants: socket.user._id,
    });
    if (conv) {
      socket.join(`conv:${conversationId}`);
    }
  });

  socket.on("conversation:leave", (conversationId) => {
    if (conversationId) {
      socket.leave(`conv:${conversationId}`);
    }
  });

  /**
   * Typing indicators
   */
  socket.on("typing:start", ({ conversationId }) => {
    if (!conversationId) return;
    socket.to(`conv:${conversationId}`).emit("typing:start", {
      conversationId,
      userId,
      userName: socket.user.name,
    });
  });

  socket.on("typing:stop", ({ conversationId }) => {
    if (!conversationId) return;
    socket.to(`conv:${conversationId}`).emit("typing:stop", {
      conversationId,
      userId,
    });
  });

  /**
   * Acknowledge delivery of undelivered messages when user comes online
   */
  socket.on("messages:ack-delivered", async () => {
    try {
      const convs = await Conversation.find({ participants: socket.user._id })
        .select("_id")
        .lean();
      const convIds = convs.map((c) => c._id);
      if (convIds.length === 0) return;

      const undelivered = await Message.find({
        conversationId: { $in: convIds },
        senderId: { $ne: socket.user._id },
        type: { $ne: "system" },
        "deliveredTo.userId": { $ne: socket.user._id },
      }).select("_id conversationId senderId status");

      if (undelivered.length === 0) return;

      const now = new Date();
      await Message.updateMany(
        { _id: { $in: undelivered.map((m) => m._id) } },
        {
          $addToSet: { deliveredTo: { userId: socket.user._id, at: now } },
        }
      );

      // Update status from "sent" -> "delivered"
      const sentIds = undelivered.filter((m) => m.status === "sent").map((m) => m._id);
      if (sentIds.length > 0) {
        await Message.updateMany({ _id: { $in: sentIds } }, { $set: { status: "delivered" } });
      }

      // Group notifications by conversation
      const byConv = new Map();
      for (const m of undelivered) {
        const cid = m.conversationId.toString();
        if (!byConv.has(cid)) byConv.set(cid, []);
        byConv.get(cid).push(m._id.toString());
      }

      for (const [cid, messageIds] of byConv.entries()) {
        io.to(`conv:${cid}`).emit("messages:delivered", {
          conversationId: cid,
          userId,
          messageIds,
          at: now,
        });
      }
    } catch (err) {
      console.error("[Socket] ack-delivered error:", err.message);
    }
  });

  /**
   * Real-time mark read
   */
  socket.on("messages:mark-read", async ({ conversationId }) => {
    try {
      if (!conversationId) return;
      const user = await User.findById(socket.user._id).select("privacy").lean();
      const readReceiptsEnabled = user?.privacy?.readReceipts !== false;

      const unread = await Message.find({
        conversationId,
        senderId: { $ne: socket.user._id },
        type: { $ne: "system" },
        "readBy.userId": { $ne: socket.user._id },
      }).select("_id deliveredTo");

      if (unread.length === 0) return;

      const now = new Date();
      const ops = unread.map((m) => {
        const update = {
          $addToSet: {
            readBy: { userId: socket.user._id, at: now },
          },
        };
        if (!m.deliveredTo.some((d) => d.userId.toString() === userId)) {
          update.$addToSet.deliveredTo = { userId: socket.user._id, at: now };
        }
        if (readReceiptsEnabled) {
          update.$set = { status: "read" };
        }
        return { updateOne: { filter: { _id: m._id }, update } };
      });
      await Message.bulkWrite(ops);

      if (readReceiptsEnabled) {
        io.to(`conv:${conversationId}`).emit("messages:read", {
          conversationId,
          userId,
          messageIds: unread.map((m) => m._id.toString()),
          at: now,
        });
      }
    } catch (err) {
      console.error("[Socket] mark-read error:", err.message);
    }
  });
}
