import mongoose from "mongoose";
import { Conversation } from "../models/Conversation.js";
import { Message } from "../models/Message.js";
import { User } from "../models/User.js";
import { uploadBufferToCloudinary, deleteFromCloudinary } from "../utils/cloudinaryHelper.js";
import { createSystemMessage } from "../utils/systemMessage.js";
import { sanitizeUserForViewer } from "./userController.js";
import { notifyMessageRequest } from "../utils/pushNotifications.js";

const PARTICIPANT_FIELDS = "name email avatar about phone isOnline lastSeen privacy";

function formatConversation(conv, userId, unreadCount = 0) {
  const uid = userId.toString();
  const participants = (conv.participants || []).map((p) => {
    if (p._id && p._id.toString() === uid) return p;
    return sanitizeUserForViewer(p);
  });

  // Hide lastMessage if it was cleared before clearedAt or deletedFor this user
  let lastMessage = conv.lastMessage || null;
  const clearedEntry = (conv.clearedBy || []).find((c) => c.userId.toString() === uid);
  if (lastMessage && clearedEntry && new Date(lastMessage.createdAt) <= new Date(clearedEntry.clearedAt)) {
    lastMessage = null;
  }

  return {
    ...conv,
    participants,
    lastMessage,
    unreadCount,
  };
}

/**
 * GET /api/conversations
 * Returns all conversations for the authenticated user with unread counts.
 */
export async function listConversations(req, res, next) {
  try {
    const userId = req.user._id;
    const conversations = await Conversation.find({
      participants: userId,
      deletedFor: { $ne: userId },
    })
      .populate("participants", PARTICIPANT_FIELDS)
      .populate("admins", "name email avatar")
      .populate({
        path: "lastMessage",
        populate: { path: "senderId", select: "name avatar" },
      })
      .sort({ lastMessageAt: -1 })
      .lean();

    // Compute unread counts per conversation in parallel
    const results = await Promise.all(
      conversations.map(async (conv) => {
        const clearedEntry = (conv.clearedBy || []).find(
          (c) => c.userId.toString() === userId.toString()
        );
        const query = {
          conversationId: conv._id,
          senderId: { $ne: userId },
          type: { $ne: "system" },
          isDeletedForEveryone: false,
          deletedFor: { $ne: userId },
          "readBy.userId": { $ne: userId },
        };
        if (clearedEntry) {
          query.createdAt = { $gt: clearedEntry.clearedAt };
        }
        const unreadCount = await Message.countDocuments(query);
        return formatConversation(conv, userId, unreadCount);
      })
    );

    res.json({ conversations: results });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/conversations/:id
 */
export async function getConversation(req, res, next) {
  try {
    const conv = await Conversation.findOne({
      _id: req.params.id,
      participants: req.user._id,
    })
      .populate("participants", PARTICIPANT_FIELDS)
      .populate("admins", "name email avatar")
      .populate({
        path: "lastMessage",
        populate: { path: "senderId", select: "name avatar" },
      })
      .lean();

    if (!conv) {
      return res.status(404).json({ message: "Conversation not found." });
    }

    res.json({ conversation: formatConversation(conv, req.user._id, 0) });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/conversations/direct
 * Find or create a 1-to-1 conversation with { recipientId }.
 */
export async function getOrCreateDirect(req, res, next) {
  try {
    const { recipientId } = req.body;
    if (!recipientId || !mongoose.Types.ObjectId.isValid(recipientId)) {
      return res.status(400).json({ message: "Valid recipientId is required." });
    }
    if (recipientId.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: "Cannot start a chat with yourself." });
    }

    const recipient = await User.findById(recipientId);
    if (!recipient) {
      return res.status(404).json({ message: "User not found." });
    }

    let conv = await Conversation.findOne({
      isGroup: false,
      participants: { $all: [req.user._id, recipientId], $size: 2 },
    });

    let isNewRequest = false;
    if (!conv) {
      conv = await Conversation.create({
        isGroup: false,
        participants: [req.user._id, recipientId],
        createdBy: req.user._id,
        lastMessageAt: new Date(),
        requestStatus: "pending",
        requestedBy: req.user._id,
      });
      isNewRequest = true;
    } else if (conv.deletedFor?.some((id) => id.toString() === req.user._id.toString())) {
      conv.deletedFor = conv.deletedFor.filter((id) => id.toString() !== req.user._id.toString());
      // If the user who previously declined chooses to start the chat again, accept it
      if (conv.requestStatus === "declined" && conv.requestedBy?.toString() !== req.user._id.toString()) {
        conv.requestStatus = "accepted";
      }
      await conv.save();
    }

    const populated = await Conversation.findById(conv._id)
      .populate("participants", PARTICIPANT_FIELDS)
      .populate({
        path: "lastMessage",
        populate: { path: "senderId", select: "name avatar" },
      })
      .lean();

    if (isNewRequest) {
      const io = req.app.get("io");
      if (io) {
        io.to(`user:${recipientId.toString()}`).emit(
          "conversation:new",
          formatConversation(populated, recipientId, 0)
        );
      }
      notifyMessageRequest({ conversation: conv, requester: req.user }).catch(() => {});
    }

    res.status(200).json({ conversation: formatConversation(populated, req.user._id, 0) });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/conversations/group
 * Creates a new group chat (supports optional multipart groupIcon upload).
 */
export async function createGroup(req, res, next) {
  try {
    const { groupName, groupDescription } = req.body;
    let participantIds = req.body.participantIds;

    if (typeof participantIds === "string") {
      try {
        participantIds = JSON.parse(participantIds);
      } catch {
        participantIds = participantIds.split(",").map((s) => s.trim()).filter(Boolean);
      }
    }

    if (!groupName?.trim()) {
      return res.status(400).json({ message: "Group name is required." });
    }
    if (!Array.isArray(participantIds) || participantIds.length === 0) {
      return res.status(400).json({ message: "Select at least one participant." });
    }

    const uniqueIds = Array.from(
      new Set([req.user._id.toString(), ...participantIds.map((id) => id.toString())])
    );

    let groupIcon = "";
    let groupIconPublicId = "";
    if (req.file) {
      const uploaded = await uploadBufferToCloudinary(req.file.buffer, {
        folder: "orvix/groups",
        resourceType: "image",
        transformation: [{ width: 512, height: 512, crop: "fill" }],
      });
      groupIcon = uploaded.url;
      groupIconPublicId = uploaded.publicId;
    }

    const conv = await Conversation.create({
      isGroup: true,
      groupName: groupName.trim().slice(0, 100),
      groupDescription: (groupDescription || "").trim().slice(0, 512),
      groupIcon,
      groupIconPublicId,
      participants: uniqueIds,
      admins: [req.user._id],
      createdBy: req.user._id,
      lastMessageAt: new Date(),
    });

    const io = req.app.get("io");
    await createSystemMessage({
      conversationId: conv._id,
      actorId: req.user._id,
      text: `${req.user.name} created group "${conv.groupName}"`,
      io,
    });

    const populated = await Conversation.findById(conv._id)
      .populate("participants", PARTICIPANT_FIELDS)
      .populate("admins", "name email avatar")
      .populate({
        path: "lastMessage",
        populate: { path: "senderId", select: "name avatar" },
      })
      .lean();

    if (io) {
      uniqueIds.forEach((uid) => {
        io.to(`user:${uid}`).emit("conversation:new", formatConversation(populated, uid, 0));
      });
    }

    res.status(201).json({ conversation: formatConversation(populated, req.user._id, 0) });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/conversations/:id/group
 * Edit group name, description, and/or icon (admin only).
 */
export async function updateGroup(req, res, next) {
  try {
    const conv = await Conversation.findById(req.params.id);
    if (!conv || !conv.isGroup) {
      return res.status(404).json({ message: "Group not found." });
    }
    const isAdmin = conv.admins.some((a) => a.toString() === req.user._id.toString());
    if (!isAdmin) {
      return res.status(403).json({ message: "Only group admins can edit group info." });
    }

    const changes = [];
    if (typeof req.body.groupName === "string" && req.body.groupName.trim()) {
      const nextName = req.body.groupName.trim().slice(0, 100);
      if (nextName !== conv.groupName) {
        conv.groupName = nextName;
        changes.push(`changed the group name to "${nextName}"`);
      }
    }
    if (typeof req.body.groupDescription === "string") {
      conv.groupDescription = req.body.groupDescription.trim().slice(0, 512);
    }
    if (req.file) {
      const uploaded = await uploadBufferToCloudinary(req.file.buffer, {
        folder: "orvix/groups",
        resourceType: "image",
        transformation: [{ width: 512, height: 512, crop: "fill" }],
      });
      if (conv.groupIconPublicId) {
        await deleteFromCloudinary(conv.groupIconPublicId, "image");
      }
      conv.groupIcon = uploaded.url;
      conv.groupIconPublicId = uploaded.publicId;
      changes.push("changed this group's icon");
    }

    await conv.save();
    const io = req.app.get("io");
    if (changes.length > 0) {
      await createSystemMessage({
        conversationId: conv._id,
        actorId: req.user._id,
        text: `${req.user.name} ${changes.join(" and ")}`,
        io,
      });
    }

    const populated = await Conversation.findById(conv._id)
      .populate("participants", PARTICIPANT_FIELDS)
      .populate("admins", "name email avatar")
      .populate({
        path: "lastMessage",
        populate: { path: "senderId", select: "name avatar" },
      })
      .lean();

    if (io) {
      io.to(`conv:${conv._id}`).emit("conversation:updated", populated);
    }

    res.json({ conversation: formatConversation(populated, req.user._id, 0) });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/conversations/:id/members
 * Add participants to a group (admin only).
 */
export async function addMembers(req, res, next) {
  try {
    const { memberIds } = req.body;
    const conv = await Conversation.findById(req.params.id);
    if (!conv || !conv.isGroup) {
      return res.status(404).json({ message: "Group not found." });
    }
    if (!conv.admins.some((a) => a.toString() === req.user._id.toString())) {
      return res.status(403).json({ message: "Only group admins can add members." });
    }
    if (!Array.isArray(memberIds) || memberIds.length === 0) {
      return res.status(400).json({ message: "Provide memberIds array." });
    }

    const existingSet = new Set(conv.participants.map((p) => p.toString()));
    const newIds = memberIds.map((id) => id.toString()).filter((id) => !existingSet.has(id));
    if (newIds.length === 0) {
      return res.status(400).json({ message: "Selected users are already in the group." });
    }

    const addedUsers = await User.find({ _id: { $in: newIds } }).select("name").lean();
    conv.participants.push(...newIds);
    conv.deletedFor = conv.deletedFor.filter((id) => !newIds.includes(id.toString()));
    await conv.save();

    const io = req.app.get("io");
    const names = addedUsers.map((u) => u.name).join(", ");
    await createSystemMessage({
      conversationId: conv._id,
      actorId: req.user._id,
      text: `${req.user.name} added ${names}`,
      io,
    });

    const populated = await Conversation.findById(conv._id)
      .populate("participants", PARTICIPANT_FIELDS)
      .populate("admins", "name email avatar")
      .populate({
        path: "lastMessage",
        populate: { path: "senderId", select: "name avatar" },
      })
      .lean();

    if (io) {
      io.to(`conv:${conv._id}`).emit("conversation:updated", populated);
      newIds.forEach((uid) => {
        io.to(`user:${uid}`).emit("conversation:new", formatConversation(populated, uid, 0));
      });
    }

    res.json({ conversation: formatConversation(populated, req.user._id, 0) });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/conversations/:id/members/:memberId
 * Remove a member from a group (admin only).
 */
export async function removeMember(req, res, next) {
  try {
    const { id, memberId } = req.params;
    const conv = await Conversation.findById(id);
    if (!conv || !conv.isGroup) {
      return res.status(404).json({ message: "Group not found." });
    }
    if (!conv.admins.some((a) => a.toString() === req.user._id.toString())) {
      return res.status(403).json({ message: "Only group admins can remove members." });
    }

    const target = await User.findById(memberId).select("name").lean();
    conv.participants = conv.participants.filter((p) => p.toString() !== memberId);
    conv.admins = conv.admins.filter((a) => a.toString() !== memberId);
    await conv.save();

    const io = req.app.get("io");
    await createSystemMessage({
      conversationId: conv._id,
      actorId: req.user._id,
      text: `${req.user.name} removed ${target?.name || "a member"}`,
      io,
    });

    const populated = await Conversation.findById(conv._id)
      .populate("participants", PARTICIPANT_FIELDS)
      .populate("admins", "name email avatar")
      .populate({
        path: "lastMessage",
        populate: { path: "senderId", select: "name avatar" },
      })
      .lean();

    if (io) {
      io.to(`conv:${conv._id}`).emit("conversation:updated", populated);
      io.to(`user:${memberId}`).emit("conversation:removed", { conversationId: conv._id.toString() });
    }

    res.json({ conversation: formatConversation(populated, req.user._id, 0) });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/conversations/:id/admins
 * Promote or demote a member: { memberId, action: "promote" | "demote" }
 */
export async function toggleAdmin(req, res, next) {
  try {
    const { memberId, action } = req.body;
    const conv = await Conversation.findById(req.params.id);
    if (!conv || !conv.isGroup) {
      return res.status(404).json({ message: "Group not found." });
    }
    if (!conv.admins.some((a) => a.toString() === req.user._id.toString())) {
      return res.status(403).json({ message: "Only group admins can manage admins." });
    }
    if (!conv.participants.some((p) => p.toString() === memberId)) {
      return res.status(400).json({ message: "User is not a participant in this group." });
    }

    const target = await User.findById(memberId).select("name").lean();
    const io = req.app.get("io");

    if (action === "promote") {
      if (!conv.admins.some((a) => a.toString() === memberId)) {
        conv.admins.push(memberId);
        await conv.save();
        await createSystemMessage({
          conversationId: conv._id,
          actorId: req.user._id,
          text: `${target?.name || "Member"} is now an admin`,
          io,
        });
      }
    } else if (action === "demote") {
      if (conv.admins.length <= 1) {
        return res.status(400).json({ message: "A group must have at least one admin." });
      }
      conv.admins = conv.admins.filter((a) => a.toString() !== memberId);
      await conv.save();
      await createSystemMessage({
        conversationId: conv._id,
        actorId: req.user._id,
        text: `${target?.name || "Member"} is no longer an admin`,
        io,
      });
    } else {
      return res.status(400).json({ message: "Invalid action. Use 'promote' or 'demote'." });
    }

    const populated = await Conversation.findById(conv._id)
      .populate("participants", PARTICIPANT_FIELDS)
      .populate("admins", "name email avatar")
      .populate({
        path: "lastMessage",
        populate: { path: "senderId", select: "name avatar" },
      })
      .lean();

    if (io) {
      io.to(`conv:${conv._id}`).emit("conversation:updated", populated);
    }

    res.json({ conversation: formatConversation(populated, req.user._id, 0) });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/conversations/:id/exit
 */
export async function exitGroup(req, res, next) {
  try {
    const conv = await Conversation.findById(req.params.id);
    if (!conv || !conv.isGroup) {
      return res.status(404).json({ message: "Group not found." });
    }
    const uid = req.user._id.toString();
    conv.participants = conv.participants.filter((p) => p.toString() !== uid);
    conv.admins = conv.admins.filter((a) => a.toString() !== uid);

    // Promote oldest remaining member if no admin remains
    if (conv.admins.length === 0 && conv.participants.length > 0) {
      conv.admins.push(conv.participants[0]);
    }
    await conv.save();

    const io = req.app.get("io");
    await createSystemMessage({
      conversationId: conv._id,
      actorId: req.user._id,
      text: `${req.user.name} left`,
      io,
    });

    const populated = await Conversation.findById(conv._id)
      .populate("participants", PARTICIPANT_FIELDS)
      .populate("admins", "name email avatar")
      .populate({
        path: "lastMessage",
        populate: { path: "senderId", select: "name avatar" },
      })
      .lean();

    if (io) {
      io.to(`conv:${conv._id}`).emit("conversation:updated", populated);
      io.to(`user:${uid}`).emit("conversation:removed", { conversationId: conv._id.toString() });
    }

    res.json({ message: "You exited the group." });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/conversations/:id
 * Delete group (admin only) or remove chat from current user's list.
 */
export async function deleteConversation(req, res, next) {
  try {
    const conv = await Conversation.findById(req.params.id);
    if (!conv) {
      return res.status(404).json({ message: "Conversation not found." });
    }

    const uid = req.user._id.toString();
    const io = req.app.get("io");

    if (conv.isGroup && conv.admins.some((a) => a.toString() === uid)) {
      // Admin deletes entire group & its media
      const mediaMessages = await Message.find({
        conversationId: conv._id,
        mediaPublicId: { $ne: "" },
      }).select("mediaPublicId mediaResourceType");

      await Promise.all(
        mediaMessages.map((m) => deleteFromCloudinary(m.mediaPublicId, m.mediaResourceType || "image"))
      );
      if (conv.groupIconPublicId) {
        await deleteFromCloudinary(conv.groupIconPublicId, "image");
      }

      const memberIds = conv.participants.map((p) => p.toString());
      await Message.deleteMany({ conversationId: conv._id });
      await Conversation.findByIdAndDelete(conv._id);

      if (io) {
        memberIds.forEach((id) => {
          io.to(`user:${id}`).emit("conversation:removed", { conversationId: conv._id.toString() });
        });
      }
      return res.json({ message: "Group deleted." });
    }

    // For 1:1 chats or non-admin, hide conversation & clear history for current user
    const clearedAt = new Date();
    const existingIdx = conv.clearedBy.findIndex((c) => c.userId.toString() === uid);
    if (existingIdx >= 0) conv.clearedBy[existingIdx].clearedAt = clearedAt;
    else conv.clearedBy.push({ userId: req.user._id, clearedAt });

    if (!conv.deletedFor.some((d) => d.toString() === uid)) {
      conv.deletedFor.push(req.user._id);
    }
    await conv.save();

    res.json({ message: "Chat deleted." });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/conversations/:id/clear
 * Clears all messages of the current chat for the current user only.
 */
export async function clearChat(req, res, next) {
  try {
    const conv = await Conversation.findOne({
      _id: req.params.id,
      participants: req.user._id,
    });
    if (!conv) {
      return res.status(404).json({ message: "Conversation not found." });
    }

    const uid = req.user._id.toString();
    const now = new Date();

    const idx = conv.clearedBy.findIndex((c) => c.userId.toString() === uid);
    if (idx >= 0) conv.clearedBy[idx].clearedAt = now;
    else conv.clearedBy.push({ userId: req.user._id, clearedAt: now });
    await conv.save();

    await Message.updateMany(
      {
        conversationId: conv._id,
        deletedFor: { $ne: req.user._id },
      },
      {
        $addToSet: { deletedFor: req.user._id },
      }
    );

    const io = req.app.get("io");
    if (io) {
      io.to(`user:${uid}`).emit("chat:cleared", { conversationId: conv._id.toString(), clearedAt: now });
    }

    res.json({ message: "Chat cleared.", clearedAt: now });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/conversations/:id/request/accept
 * Recipient accepts a pending 1:1 message request.
 */
export async function acceptMessageRequest(req, res, next) {
  try {
    const conv = await Conversation.findOne({
      _id: req.params.id,
      participants: req.user._id,
      isGroup: false,
    });
    if (!conv) {
      return res.status(404).json({ message: "Conversation not found." });
    }

    const uid = req.user._id.toString();
    if (conv.requestStatus === "accepted") {
      const existing = await Conversation.findById(conv._id)
        .populate("participants", PARTICIPANT_FIELDS)
        .populate({
          path: "lastMessage",
          populate: { path: "senderId", select: "name avatar" },
        })
        .lean();
      return res.json({ conversation: formatConversation(existing, req.user._id, 0) });
    }

    if (conv.requestedBy && conv.requestedBy.toString() === uid) {
      return res.status(403).json({ message: "Only the recipient can accept a message request." });
    }

    conv.requestStatus = "accepted";
    conv.deletedFor = [];
    conv.lastMessageAt = new Date();
    await conv.save();

    const io = req.app.get("io");
    const sysMsg = await createSystemMessage(
      io,
      conv._id,
      `${req.user.name} accepted the message request.`
    );
    conv.lastMessage = sysMsg._id;
    conv.lastMessageAt = sysMsg.createdAt;
    await conv.save();

    const populated = await Conversation.findById(conv._id)
      .populate("participants", PARTICIPANT_FIELDS)
      .populate({
        path: "lastMessage",
        populate: { path: "senderId", select: "name avatar" },
      })
      .lean();

    if (io) {
      conv.participants.forEach((pid) => {
        io.to(`user:${pid.toString()}`).emit(
          "conversation:updated",
          formatConversation(populated, pid, 0)
        );
      });
    }

    res.json({ conversation: formatConversation(populated, req.user._id, 0) });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/conversations/:id/request/decline
 * Recipient declines a pending 1:1 message request.
 */
export async function declineMessageRequest(req, res, next) {
  try {
    const conv = await Conversation.findOne({
      _id: req.params.id,
      participants: req.user._id,
      isGroup: false,
    });
    if (!conv) {
      return res.status(404).json({ message: "Conversation not found." });
    }

    const uid = req.user._id.toString();
    if (conv.requestedBy && conv.requestedBy.toString() === uid) {
      return res.status(403).json({ message: "Only the recipient can decline a message request." });
    }

    conv.requestStatus = "declined";
    if (!conv.deletedFor.some((id) => id.toString() === uid)) {
      conv.deletedFor.push(req.user._id);
    }
    await conv.save();

    const populated = await Conversation.findById(conv._id)
      .populate("participants", PARTICIPANT_FIELDS)
      .populate({
        path: "lastMessage",
        populate: { path: "senderId", select: "name avatar" },
      })
      .lean();

    const io = req.app.get("io");
    if (io) {
      io.to(`user:${uid}`).emit("conversation:removed", {
        conversationId: conv._id.toString(),
      });
      conv.participants.forEach((pid) => {
        if (pid.toString() !== uid) {
          io.to(`user:${pid.toString()}`).emit(
            "conversation:updated",
            formatConversation(populated, pid, 0)
          );
        }
      });
    }

    res.json({ conversationId: conv._id.toString(), requestStatus: "declined" });
  } catch (err) {
    next(err);
  }
}
