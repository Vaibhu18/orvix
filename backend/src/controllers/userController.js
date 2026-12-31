import { User } from "../models/User.js";
import { uploadBufferToCloudinary, deleteFromCloudinary } from "../utils/cloudinaryHelper.js";
import { isValidExpoPushToken } from "../utils/pushNotifications.js";

/**
 * GET /api/users/search?q=
 */
export async function searchUsers(req, res, next) {
  try {
    const q = (req.query.q || "").trim();
    const filter = { _id: { $ne: req.user._id } };

    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(escaped, "i");
      filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
    }

    const users = await User.find(filter)
      .select("name email avatar about phone isOnline lastSeen privacy")
      .sort({ isOnline: -1, name: 1 })
      .limit(50)
      .lean();

    // Respect privacy settings when returning users
    const sanitized = users.map((u) => sanitizeUserForViewer(u));
    res.json({ users: sanitized });
  } catch (err) {
    next(err);
  }
}

/**
 * Helper to apply another user's privacy settings
 */
export function sanitizeUserForViewer(u) {
  if (!u) return u;
  const copy = { ...u };
  const privacy = copy.privacy || {};
  if (privacy.lastSeen === "nobody") {
    copy.isOnline = false;
    copy.lastSeen = null;
  }
  if (privacy.profilePhoto === "nobody") {
    copy.avatar = "";
  }
  if (privacy.about === "nobody") {
    copy.about = "";
  }
  return copy;
}

/**
 * PATCH /api/users/profile
 */
export async function updateProfile(req, res, next) {
  try {
    const { name, about, phone } = req.body;
    const updates = {};

    if (typeof name === "string" && name.trim()) {
      updates.name = name.trim().slice(0, 60);
    }
    if (typeof about === "string") {
      updates.about = about.trim().slice(0, 139);
    }
    if (typeof phone === "string") {
      updates.phone = phone.trim().slice(0, 24);
    }

    const user = await User.findByIdAndUpdate(req.user._id, updates, {
      new: true,
      runValidators: true,
    });

    const io = req.app.get("io");
    if (io) {
      io.emit("user:updated", {
        _id: user._id,
        name: user.name,
        about: user.about,
        avatar: user.avatar,
        privacy: user.privacy,
      });
    }

    res.json({ user });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/users/avatar
 */
export async function updateAvatar(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "Please upload an image file." });
    }

    const currentUser = await User.findById(req.user._id);
    const uploaded = await uploadBufferToCloudinary(req.file.buffer, {
      folder: "orvix/avatars",
      resourceType: "image",
      transformation: [{ width: 512, height: 512, crop: "fill", gravity: "face" }],
    });

    if (currentUser.avatarPublicId) {
      await deleteFromCloudinary(currentUser.avatarPublicId, "image");
    }

    currentUser.avatar = uploaded.url;
    currentUser.avatarPublicId = uploaded.publicId;
    await currentUser.save();

    const io = req.app.get("io");
    if (io) {
      io.emit("user:updated", {
        _id: currentUser._id,
        name: currentUser.name,
        about: currentUser.about,
        avatar: currentUser.avatar,
        privacy: currentUser.privacy,
      });
    }

    res.json({ user: currentUser });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/users/avatar
 */
export async function removeAvatar(req, res, next) {
  try {
    const currentUser = await User.findById(req.user._id);
    if (currentUser.avatarPublicId) {
      await deleteFromCloudinary(currentUser.avatarPublicId, "image");
    }
    currentUser.avatar = "";
    currentUser.avatarPublicId = "";
    await currentUser.save();

    const io = req.app.get("io");
    if (io) {
      io.emit("user:updated", {
        _id: currentUser._id,
        name: currentUser.name,
        about: currentUser.about,
        avatar: "",
        privacy: currentUser.privacy,
      });
    }

    res.json({ user: currentUser });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/users/privacy
 */
export async function updatePrivacy(req, res, next) {
  try {
    const { lastSeen, profilePhoto, about, readReceipts } = req.body;
    const validScopes = ["everyone", "contacts", "nobody"];

    const privacyUpdate = {};
    if (validScopes.includes(lastSeen)) privacyUpdate["privacy.lastSeen"] = lastSeen;
    if (validScopes.includes(profilePhoto)) privacyUpdate["privacy.profilePhoto"] = profilePhoto;
    if (validScopes.includes(about)) privacyUpdate["privacy.about"] = about;
    if (typeof readReceipts === "boolean") privacyUpdate["privacy.readReceipts"] = readReceipts;

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: privacyUpdate },
      { new: true }
    );

    const io = req.app.get("io");
    if (io) {
      io.emit("user:updated", {
        _id: user._id,
        name: user.name,
        about: user.about,
        avatar: user.avatar,
        privacy: user.privacy,
      });
    }

    res.json({ user });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/users/chat-preferences/:conversationId
 * Supports toggling pin, archive, mute, favorite, or markUnread
 */
export async function updateChatPreferences(req, res, next) {
  try {
    const { conversationId } = req.params;
    const { action } = req.body;

    const fieldMap = {
      pin: "pinnedChats",
      unpin: "pinnedChats",
      archive: "archivedChats",
      unarchive: "archivedChats",
      mute: "mutedChats",
      unmute: "mutedChats",
      favorite: "favoriteChats",
      unfavorite: "favoriteChats",
      markUnread: "markedUnreadChats",
      markRead: "markedUnreadChats",
    };

    const field = fieldMap[action];
    if (!field) {
      return res.status(400).json({ message: "Invalid chat preference action." });
    }

    const isAdd = ["pin", "archive", "mute", "favorite", "markUnread"].includes(action);
    const updateOp = isAdd
      ? { $addToSet: { [field]: conversationId } }
      : { $pull: { [field]: conversationId } };

    // Archiving a chat automatically unpins it
    if (action === "archive") {
      updateOp.$pull = { ...(updateOp.$pull || {}), pinnedChats: conversationId };
    }

    const user = await User.findByIdAndUpdate(req.user._id, updateOp, { new: true });

    res.json({
      pinnedChats: user.pinnedChats,
      archivedChats: user.archivedChats,
      mutedChats: user.mutedChats,
      favoriteChats: user.favoriteChats,
      markedUnreadChats: user.markedUnreadChats,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/users/push-token
 * Registers an Expo Push Token for background call/message notifications.
 */
export async function registerPushToken(req, res, next) {
  try {
    const token = (req.body?.token || "").trim();
    const rawPlatform = (req.body?.platform || "android").toLowerCase();
    const platform = ["android", "ios", "web"].includes(rawPlatform) ? rawPlatform : "unknown";

    if (!isValidExpoPushToken(token)) {
      return res.status(400).json({ message: "Valid Expo push token is required." });
    }

    // Ensure this device token isn't left linked to another account on the same phone
    await User.updateMany(
      { _id: { $ne: req.user._id }, "pushTokens.token": token },
      { $pull: { pushTokens: { token } } }
    );

    await User.findByIdAndUpdate(req.user._id, {
      $pull: { pushTokens: { token } },
    });

    await User.findByIdAndUpdate(req.user._id, {
      $push: {
        pushTokens: {
          $each: [{ token, platform, updatedAt: new Date() }],
          $slice: -10,
        },
      },
    });

    res.json({ registered: true });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/users/push-token
 */
export async function unregisterPushToken(req, res, next) {
  try {
    const token = (req.body?.token || req.query?.token || "").trim();
    if (!token) {
      return res.status(400).json({ message: "Push token is required." });
    }
    await User.findByIdAndUpdate(req.user._id, {
      $pull: { pushTokens: { token } },
    });
    res.json({ removed: true });
  } catch (err) {
    next(err);
  }
}
