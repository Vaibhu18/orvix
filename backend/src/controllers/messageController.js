import { Message } from "../models/Message.js";
import { Conversation } from "../models/Conversation.js";
import { User } from "../models/User.js";
import {
  uploadBufferToCloudinary,
  deleteFromCloudinary,
  detectMediaCategory,
} from "../utils/cloudinaryHelper.js";
import { notifyNewMessage } from "../utils/pushNotifications.js";

const EDIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

const MESSAGE_POPULATE = [
  { path: "senderId", select: "name email avatar" },
  {
    path: "replyTo",
    select: "text type mediaUrl fileName senderId isDeletedForEveryone isViewOnce",
    populate: { path: "senderId", select: "name avatar" },
  },
  { path: "reactions.userId", select: "name avatar" },
  { path: "deliveredTo.userId", select: "name avatar" },
  { path: "readBy.userId", select: "name avatar" },
  { path: "viewedBy.userId", select: "name avatar" },
  { path: "statusQuote.ownerId", select: "name avatar" },
];

/**
 * Redacts view-once media URL for recipients who have already opened it
 * (and prevents leaking URL before viewing endpoint marks it opened).
 */
export function sanitizeMessageForUser(msg, viewerId) {
  if (!msg) return msg;
  const uid = viewerId.toString();
  const senderIdStr = (msg.senderId?._id || msg.senderId || "").toString();

  if (msg.isDeletedForEveryone) {
    return {
      ...msg,
      text: "",
      mediaUrl: "",
      fileName: "",
      waveform: [],
      reactions: [],
    };
  }

  if (msg.isViewOnce && senderIdStr !== uid) {
    const hasViewed = (msg.viewedBy || []).some(
      (v) => (v.userId?._id || v.userId || "").toString() === uid
    );
    // Strip direct mediaUrl from list payload; client fetches it via POST /messages/:id/view-once
    return {
      ...msg,
      mediaUrl: "",
      viewOnceOpened: hasViewed,
    };
  }

  return msg;
}

/**
 * GET /api/messages/:conversationId
 * Paginated message history respecting clearedBy and deletedFor.
 */
export async function getMessages(req, res, next) {
  try {
    const { conversationId } = req.params;
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const before = req.query.before;

    const conv = await Conversation.findOne({
      _id: conversationId,
      participants: req.user._id,
    }).lean();

    if (!conv) {
      return res.status(404).json({ message: "Conversation not found." });
    }

    const query = {
      conversationId,
      deletedFor: { $ne: req.user._id },
    };

    const clearedEntry = (conv.clearedBy || []).find(
      (c) => c.userId.toString() === req.user._id.toString()
    );
    if (clearedEntry) {
      query.createdAt = { $gt: clearedEntry.clearedAt };
    }
    if (before) {
      query.createdAt = { ...(query.createdAt || {}), $lt: new Date(before) };
    }

    const messages = await Message.find(query)
      .populate(MESSAGE_POPULATE)
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .lean();

    const hasMore = messages.length > limit;
    const slice = hasMore ? messages.slice(0, limit) : messages;
    slice.reverse();

    res.json({
      messages: slice.map((m) => sanitizeMessageForUser(m, req.user._id)),
      hasMore,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/messages
 * Send text message or multipart media message (images, videos, docs, voice notes, view-once).
 */
export async function sendMessage(req, res, next) {
  try {
    const {
      conversationId,
      text = "",
      replyTo,
      isViewOnce,
      duration,
      waveform,
      clientTempId = "",
      statusQuote,
    } = req.body;

    if (!conversationId) {
      return res.status(400).json({ message: "conversationId is required." });
    }

    const conv = await Conversation.findOne({
      _id: conversationId,
      participants: req.user._id,
    });
    if (!conv) {
      return res.status(404).json({ message: "Conversation not found." });
    }

    if (!conv.isGroup && conv.requestStatus && conv.requestStatus !== "accepted") {
      return res.status(403).json({
        message:
          conv.requestStatus === "declined"
            ? "This message request was declined."
            : "Message request pending. Messaging is enabled once the participant accepts.",
      });
    }

    if (!req.file && !text.trim() && !statusQuote) {
      return res.status(400).json({ message: "Message content or attachment is required." });
    }

    let messageData = {
      conversationId: conv._id,
      senderId: req.user._id,
      type: "text",
      text: text.trim(),
      replyTo: replyTo || null,
      clientTempId,
      status: "sent",
    };

    if (statusQuote) {
      try {
        messageData.statusQuote =
          typeof statusQuote === "string" ? JSON.parse(statusQuote) : statusQuote;
      } catch {
        // ignore invalid statusQuote JSON
      }
    }

    if (req.file) {
      const { messageType, resourceType } = detectMediaCategory(req.file.mimetype);
      const uploaded = await uploadBufferToCloudinary(req.file.buffer, {
        folder: `orvix/messages/${messageType}s`,
        resourceType,
      });

      let parsedWaveform = [];
      if (waveform) {
        try {
          parsedWaveform = typeof waveform === "string" ? JSON.parse(waveform) : waveform;
        } catch {
          parsedWaveform = [];
        }
      }

      const viewOnceBool =
        (isViewOnce === true || isViewOnce === "true") &&
        (messageType === "image" || messageType === "video");

      messageData = {
        ...messageData,
        type: messageType,
        mediaUrl: uploaded.url,
        mediaPublicId: uploaded.publicId,
        mediaResourceType: resourceType,
        fileName: req.file.originalname,
        fileSize: req.file.size || uploaded.bytes || 0,
        mimeType: req.file.mimetype,
        duration: Number(duration) || Math.round(uploaded.duration || 0),
        waveform: Array.isArray(parsedWaveform) ? parsedWaveform.slice(0, 64) : [],
        isViewOnce: viewOnceBool,
      };
    }

    const message = await Message.create(messageData);

    // Check which recipients are currently online to mark delivered immediately
    const onlineRecipients = await User.find({
      _id: { $in: conv.participants.filter((p) => p.toString() !== req.user._id.toString()) },
      isOnline: true,
    }).select("_id");

    if (onlineRecipients.length > 0) {
      const now = new Date();
      message.deliveredTo = onlineRecipients.map((u) => ({ userId: u._id, at: now }));
      message.status = "delivered";
      await message.save();
    }

    // Update conversation last message & un-delete for all participants
    conv.lastMessage = message._id;
    conv.lastMessageAt = message.createdAt;
    conv.deletedFor = [];
    await conv.save();

    const populated = await Message.findById(message._id).populate(MESSAGE_POPULATE).lean();

    const io = req.app.get("io");
    if (io) {
      // Send full payload to sender, sanitized payload (view-once URL stripped) to others
      conv.participants.forEach((participantId) => {
        const pid = participantId.toString();
        const payload =
          pid === req.user._id.toString()
            ? populated
            : sanitizeMessageForUser(populated, pid);
        io.to(`user:${pid}`).emit("message:new", payload);
      });
    }

    // Send push notifications to mobile devices (respects mutedChats)
    notifyNewMessage({ conversation: conv, message: populated, sender: req.user }).catch(() => {});

    res.status(201).json({ message: populated });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/messages/:id/view-once
 * Opens a view-once image/video once for a recipient, marks viewedBy, and returns mediaUrl.
 */
export async function openViewOnce(req, res, next) {
  try {
    const message = await Message.findById(req.params.id);
    if (!message || !message.isViewOnce) {
      return res.status(404).json({ message: "View-once message not found." });
    }

    const conv = await Conversation.findOne({
      _id: message.conversationId,
      participants: req.user._id,
    });
    if (!conv) {
      return res.status(403).json({ message: "Not authorized to view this message." });
    }

    const uid = req.user._id.toString();
    const isSender = message.senderId.toString() === uid;
    if (isSender) {
      return res.status(403).json({ message: "You already sent this view-once media." });
    }

    const alreadyViewed = message.viewedBy.some((v) => v.userId.toString() === uid);
    if (alreadyViewed) {
      return res.status(410).json({ message: "This view-once media has already been opened." });
    }

    const viewedAt = new Date();
    message.viewedBy.push({ userId: req.user._id, at: viewedAt });
    await message.save();

    const io = req.app.get("io");
    if (io) {
      io.to(`conv:${message.conversationId}`).emit("message:view-once-opened", {
        messageId: message._id.toString(),
        conversationId: message.conversationId.toString(),
        userId: uid,
        viewedAt,
      });
    }

    res.json({
      mediaUrl: message.mediaUrl,
      type: message.type,
      text: message.text,
      viewedAt,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/messages/:id/edit
 */
export async function editMessage(req, res, next) {
  try {
    const { text } = req.body;
    if (!text || !text.trim()) {
      return res.status(400).json({ message: "Message text cannot be empty." });
    }

    const message = await Message.findById(req.params.id);
    if (!message) return res.status(404).json({ message: "Message not found." });

    if (message.senderId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "You can only edit your own messages." });
    }
    if (message.isDeletedForEveryone || message.type === "system") {
      return res.status(400).json({ message: "This message cannot be edited." });
    }
    if (Date.now() - new Date(message.createdAt).getTime() > EDIT_WINDOW_MS) {
      return res.status(400).json({ message: "Edit window (15 minutes) has expired." });
    }

    message.text = text.trim();
    message.isEdited = true;
    message.editedAt = new Date();
    await message.save();

    const populated = await Message.findById(message._id).populate(MESSAGE_POPULATE).lean();
    const io = req.app.get("io");
    if (io) {
      io.to(`conv:${message.conversationId}`).emit("message:updated", populated);
    }

    res.json({ message: populated });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/messages/:id
 * Query/Body: { scope: "me" | "everyone" }
 */
export async function deleteMessage(req, res, next) {
  try {
    const scope = req.body?.scope || req.query?.scope || "me";
    const message = await Message.findById(req.params.id);
    if (!message) return res.status(404).json({ message: "Message not found." });

    const uid = req.user._id.toString();
    const conv = await Conversation.findOne({
      _id: message.conversationId,
      participants: req.user._id,
    });
    if (!conv) return res.status(403).json({ message: "Forbidden." });

    const io = req.app.get("io");

    if (scope === "everyone") {
      const isSender = message.senderId.toString() === uid;
      const isGroupAdmin =
        conv.isGroup && conv.admins.some((a) => a.toString() === uid);

      if (!isSender && !isGroupAdmin) {
        return res.status(403).json({ message: "Only the sender can delete for everyone." });
      }

      if (message.mediaPublicId) {
        await deleteFromCloudinary(message.mediaPublicId, message.mediaResourceType || "image");
      }

      message.isDeletedForEveryone = true;
      message.deletedAt = new Date();
      message.text = "";
      message.mediaUrl = "";
      message.mediaPublicId = "";
      message.reactions = [];
      message.fileName = "";
      await message.save();

      if (io) {
        io.to(`conv:${message.conversationId}`).emit("message:deleted-everyone", {
          messageId: message._id.toString(),
          conversationId: message.conversationId.toString(),
          deletedAt: message.deletedAt,
        });
      }

      return res.json({ scope: "everyone", messageId: message._id });
    }

    // Delete for Me
    if (!message.deletedFor.some((id) => id.toString() === uid)) {
      message.deletedFor.push(req.user._id);
      await message.save();
    }

    if (io) {
      io.to(`user:${uid}`).emit("message:deleted-me", {
        messageId: message._id.toString(),
        conversationId: message.conversationId.toString(),
      });
    }

    res.json({ scope: "me", messageId: message._id });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/messages/:id/react
 * Toggles or replaces current user's emoji reaction.
 */
export async function reactToMessage(req, res, next) {
  try {
    const { emoji } = req.body;
    const message = await Message.findById(req.params.id);
    if (!message || message.isDeletedForEveryone) {
      return res.status(404).json({ message: "Message not found." });
    }

    const uid = req.user._id.toString();
    const existingIdx = message.reactions.findIndex((r) => r.userId.toString() === uid);

    if (!emoji) {
      if (existingIdx >= 0) message.reactions.splice(existingIdx, 1);
    } else if (existingIdx >= 0) {
      if (message.reactions[existingIdx].emoji === emoji) {
        // Clicking the same emoji removes reaction
        message.reactions.splice(existingIdx, 1);
      } else {
        message.reactions[existingIdx].emoji = emoji;
        message.reactions[existingIdx].createdAt = new Date();
      }
    } else {
      message.reactions.push({ userId: req.user._id, emoji, createdAt: new Date() });
    }

    await message.save();
    const populated = await Message.findById(message._id)
      .populate("reactions.userId", "name avatar")
      .select("conversationId reactions")
      .lean();

    const io = req.app.get("io");
    if (io) {
      io.to(`conv:${message.conversationId}`).emit("message:reacted", {
        messageId: message._id.toString(),
        conversationId: message.conversationId.toString(),
        reactions: populated.reactions,
      });
    }

    res.json({ reactions: populated.reactions });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/messages/:id/star
 */
export async function toggleStarMessage(req, res, next) {
  try {
    const message = await Message.findById(req.params.id);
    if (!message) return res.status(404).json({ message: "Message not found." });

    const uid = req.user._id.toString();
    const isStarred = message.starredBy.some((id) => id.toString() === uid);
    if (isStarred) {
      message.starredBy = message.starredBy.filter((id) => id.toString() !== uid);
    } else {
      message.starredBy.push(req.user._id);
    }
    await message.save();

    res.json({ messageId: message._id, isStarred: !isStarred });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/messages/starred/all
 */
export async function getStarredMessages(req, res, next) {
  try {
    const conversationId = req.query.conversationId;
    const query = {
      starredBy: req.user._id,
      deletedFor: { $ne: req.user._id },
      isDeletedForEveryone: false,
    };
    if (conversationId) query.conversationId = conversationId;

    const messages = await Message.find(query)
      .populate(MESSAGE_POPULATE)
      .populate({
        path: "conversationId",
        select: "isGroup groupName groupIcon participants",
        populate: { path: "participants", select: "name avatar" },
      })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    res.json({ messages });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/messages/:id/forward
 * Forward a message to one or multiple conversations.
 */
export async function forwardMessage(req, res, next) {
  try {
    const { conversationIds } = req.body;
    if (!Array.isArray(conversationIds) || conversationIds.length === 0) {
      return res.status(400).json({ message: "Select at least one chat to forward to." });
    }

    const original = await Message.findById(req.params.id).lean();
    if (!original || original.isDeletedForEveryone || original.isViewOnce) {
      return res.status(400).json({ message: "This message cannot be forwarded." });
    }

    const io = req.app.get("io");
    const forwardedMessages = [];

    for (const targetConvId of conversationIds) {
      const conv = await Conversation.findOne({
        _id: targetConvId,
        participants: req.user._id,
      });
      if (!conv) continue;
      if (!conv.isGroup && conv.requestStatus && conv.requestStatus !== "accepted") {
        continue;
      }

      const msg = await Message.create({
        conversationId: conv._id,
        senderId: req.user._id,
        type: original.type,
        text: original.text,
        mediaUrl: original.mediaUrl,
        mediaPublicId: "", // don't tie forwarded copy to original's publicId deletion
        mediaResourceType: original.mediaResourceType,
        fileName: original.fileName,
        fileSize: original.fileSize,
        mimeType: original.mimeType,
        duration: original.duration,
        waveform: original.waveform,
        isForwarded: true,
        status: "sent",
      });

      conv.lastMessage = msg._id;
      conv.lastMessageAt = msg.createdAt;
      conv.deletedFor = [];
      await conv.save();

      const populated = await Message.findById(msg._id).populate(MESSAGE_POPULATE).lean();
      forwardedMessages.push(populated);

      if (io) {
        io.to(`conv:${conv._id}`).emit("message:new", populated);
      }
      notifyNewMessage({ conversation: conv, message: populated, sender: req.user }).catch(() => {});
    }

    res.status(201).json({ messages: forwardedMessages });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/messages/:conversationId/search?q=
 */
export async function searchMessagesInChat(req, res, next) {
  try {
    const q = (req.query.q || "").trim();
    if (!q) return res.json({ messages: [] });

    const conv = await Conversation.findOne({
      _id: req.params.conversationId,
      participants: req.user._id,
    }).lean();
    if (!conv) return res.status(404).json({ message: "Conversation not found." });

    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");

    const query = {
      conversationId: conv._id,
      deletedFor: { $ne: req.user._id },
      isDeletedForEveryone: false,
      $or: [{ text: regex }, { fileName: regex }],
    };

    const clearedEntry = (conv.clearedBy || []).find(
      (c) => c.userId.toString() === req.user._id.toString()
    );
    if (clearedEntry) {
      query.createdAt = { $gt: clearedEntry.clearedAt };
    }

    const messages = await Message.find(query)
      .populate("senderId", "name avatar")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    res.json({ messages });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/messages/:conversationId/media
 * Returns shared media (images/videos) and documents for Contact/Group info drawer.
 */
export async function getSharedMedia(req, res, next) {
  try {
    const conv = await Conversation.findOne({
      _id: req.params.conversationId,
      participants: req.user._id,
    }).lean();
    if (!conv) return res.status(404).json({ message: "Conversation not found." });

    const baseQuery = {
      conversationId: conv._id,
      deletedFor: { $ne: req.user._id },
      isDeletedForEveryone: false,
      isViewOnce: false,
    };

    const clearedEntry = (conv.clearedBy || []).find(
      (c) => c.userId.toString() === req.user._id.toString()
    );
    if (clearedEntry) {
      baseQuery.createdAt = { $gt: clearedEntry.clearedAt };
    }

    const [media, docs] = await Promise.all([
      Message.find({ ...baseQuery, type: { $in: ["image", "video"] } })
        .select("type mediaUrl text createdAt senderId")
        .sort({ createdAt: -1 })
        .limit(60)
        .lean(),
      Message.find({ ...baseQuery, type: "document" })
        .select("type mediaUrl fileName fileSize mimeType createdAt senderId")
        .sort({ createdAt: -1 })
        .limit(40)
        .lean(),
    ]);

    res.json({ media, docs });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/messages/:conversationId/read
 * Marks all unread messages in the conversation as read by current user.
 */
export async function markConversationRead(req, res, next) {
  try {
    const { conversationId } = req.params;
    const conv = await Conversation.findOne({
      _id: conversationId,
      participants: req.user._id,
    }).lean();
    if (!conv) return res.status(404).json({ message: "Conversation not found." });

    // Remove manual unread flag if set
    await User.findByIdAndUpdate(req.user._id, {
      $pull: { markedUnreadChats: conversationId },
    });

    const now = new Date();
    const unreadMsgs = await Message.find({
      conversationId,
      senderId: { $ne: req.user._id },
      type: { $ne: "system" },
      "readBy.userId": { $ne: req.user._id },
    }).select("_id senderId deliveredTo readBy");

    if (unreadMsgs.length > 0) {
      const readReceiptsEnabled = req.user.privacy?.readReceipts !== false;

      const ops = unreadMsgs.map((m) => {
        const update = {
          $addToSet: {
            readBy: { userId: req.user._id, at: now },
          },
        };
        if (!m.deliveredTo.some((d) => d.userId.toString() === req.user._id.toString())) {
          update.$addToSet.deliveredTo = { userId: req.user._id, at: now };
        }
        if (readReceiptsEnabled) {
          update.$set = { status: "read" };
        }
        return {
          updateOne: {
            filter: { _id: m._id },
            update,
          },
        };
      });

      await Message.bulkWrite(ops);

      const io = req.app.get("io");
      if (io && readReceiptsEnabled) {
        io.to(`conv:${conversationId}`).emit("messages:read", {
          conversationId,
          userId: req.user._id.toString(),
          messageIds: unreadMsgs.map((m) => m._id.toString()),
          at: now,
        });
      }
    }

    res.json({ updatedCount: unreadMsgs.length });
  } catch (err) {
    next(err);
  }
}
