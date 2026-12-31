import { User } from "../models/User.js";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_TOKEN_RE = /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/;

export function isValidExpoPushToken(token) {
  return typeof token === "string" && EXPO_TOKEN_RE.test(token.trim());
}

function buildMessagePreview(message) {
  if (!message) return "New message";
  if (message.isDeletedForEveryone) return "This message was deleted";
  if (message.isViewOnce) {
    return message.type === "video" ? "View-once video" : "View-once photo";
  }
  switch (message.type) {
    case "image":
      return message.text ? `Photo: ${message.text}` : "Photo";
    case "video":
      return message.text ? `Video: ${message.text}` : "Video";
    case "audio":
      return "Voice message";
    case "document":
      return message.fileName ? `Document: ${message.fileName}` : "Document";
    default:
      return (message.text || "New message").slice(0, 180);
  }
}

async function sendExpoPushMessages(messages = []) {
  if (!Array.isArray(messages) || messages.length === 0) return;

  const chunks = [];
  for (let i = 0; i < messages.length; i += 100) {
    chunks.push(messages.slice(i, i + 100));
  }

  for (const chunk of chunks) {
    try {
      const response = await fetch(EXPO_PUSH_URL, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Accept-Encoding": "gzip, deflate",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(chunk),
      });

      if (!response.ok) {
        console.error("[Push] Expo API error:", response.status);
        continue;
      }

      const json = await response.json().catch(() => null);
      const tickets = Array.isArray(json?.data) ? json.data : [];
      const deadTokens = [];

      tickets.forEach((ticket, idx) => {
        if (ticket?.status === "error") {
          console.error(
            "[Push] Ticket error:",
            ticket.message || ticket.details?.error || JSON.stringify(ticket)
          );
          if (ticket?.details?.error === "DeviceNotRegistered") {
            const dead = chunk[idx]?.to;
            if (dead) deadTokens.push(dead);
          }
        }
      });

      if (deadTokens.length > 0) {
        await User.updateMany(
          { "pushTokens.token": { $in: deadTokens } },
          { $pull: { pushTokens: { token: { $in: deadTokens } } } }
        ).catch(() => {});
      }
    } catch (err) {
      console.error("[Push] Send failed:", err.message);
    }
  }
}

export async function notifyNewMessage({ conversation, message, sender }) {
  try {
    if (!conversation || !message || !sender || message.type === "system") return;
    const senderId = sender._id.toString();
    const convId = conversation._id.toString();

    const recipientIds = (conversation.participants || [])
      .map((p) => (p?._id || p)?.toString())
      .filter((pid) => pid && pid !== senderId);

    if (recipientIds.length === 0) return;

    const recipients = await User.find({
      _id: { $in: recipientIds },
      "pushTokens.0": { $exists: true },
    })
      .select("pushTokens mutedChats")
      .lean();

    const preview = buildMessagePreview(message);
    const title = conversation.isGroup
      ? conversation.groupName || "Group chat"
      : sender.name || "Orvix";
    const body = conversation.isGroup
      ? `${sender.name || "Member"}: ${preview}`
      : preview;

    const payloads = [];
    for (const user of recipients) {
      const isMuted = (user.mutedChats || []).some((id) => id.toString() === convId);
      if (isMuted) continue;

      const uniqueTokens = Array.from(
        new Set((user.pushTokens || []).map((t) => t?.token).filter(isValidExpoPushToken))
      );

      for (const token of uniqueTokens) {
        payloads.push({
          to: token,
          sound: "default",
          priority: "high",
          channelId: "messages",
          title,
          body,
          data: {
            type: "message",
            conversationId: convId,
            messageId: message._id?.toString() || "",
            senderName: sender.name || "",
          },
        });
      }
    }

    await sendExpoPushMessages(payloads);
  } catch (err) {
    console.error("[Push] notifyNewMessage error:", err.message);
  }
}

export async function notifyIncomingCall({
  targetUserIds,
  callId,
  conversationId,
  callType,
  isGroupCall,
  caller,
  participants = [],
}) {
  try {
    if (!Array.isArray(targetUserIds) || targetUserIds.length === 0) return;

    const recipients = await User.find({
      _id: { $in: targetUserIds },
      "pushTokens.0": { $exists: true },
    })
      .select("pushTokens")
      .lean();

    const kind = callType === "video" ? "video" : "voice";
    const title = isGroupCall
      ? `${caller?.name || "Someone"} (Group call)`
      : caller?.name || "Orvix call";
    const body = `Incoming Orvix ${kind} call`;

    const compactParticipants = participants.slice(0, 8).map((p) => ({
      _id: (p?._id || p)?.toString?.() || "",
      name: p?.name || "",
      avatar: p?.avatar || "",
    }));

    const payloads = [];
    for (const user of recipients) {
      const uniqueTokens = Array.from(
        new Set((user.pushTokens || []).map((t) => t?.token).filter(isValidExpoPushToken))
      );
      for (const token of uniqueTokens) {
        payloads.push({
          to: token,
          sound: "default",
          priority: "high",
          ttl: 45,
          channelId: "calls",
          categoryId: "incoming_call",
          title,
          body,
          data: {
            type: "call",
            callId: String(callId),
            conversationId: conversationId ? String(conversationId) : "",
            callType: kind,
            isGroupCall: Boolean(isGroupCall),
            caller: {
              _id: caller?._id?.toString?.() || "",
              name: caller?.name || "Unknown",
              avatar: caller?.avatar || "",
            },
            participants: compactParticipants,
          },
        });
      }
    }

    await sendExpoPushMessages(payloads);
  } catch (err) {
    console.error("[Push] notifyIncomingCall error:", err.message);
  }
}

export async function notifyMissedCall({ targetUserIds, callId, conversationId, callType, caller }) {
  try {
    if (!Array.isArray(targetUserIds) || targetUserIds.length === 0) return;

    const recipients = await User.find({
      _id: { $in: targetUserIds },
      "pushTokens.0": { $exists: true },
    })
      .select("pushTokens")
      .lean();

    const kind = callType === "video" ? "video" : "voice";
    const payloads = [];
    for (const user of recipients) {
      const uniqueTokens = Array.from(
        new Set((user.pushTokens || []).map((t) => t?.token).filter(isValidExpoPushToken))
      );
      for (const token of uniqueTokens) {
        payloads.push({
          to: token,
          sound: "default",
          priority: "high",
          channelId: "messages",
          title: `Missed ${kind} call`,
          body: caller?.name || "Orvix user",
          data: {
            type: "missed_call",
            callId: String(callId),
            conversationId: conversationId ? String(conversationId) : "",
          },
        });
      }
    }

    await sendExpoPushMessages(payloads);
  } catch (err) {
    console.error("[Push] notifyMissedCall error:", err.message);
  }
}

export async function notifyMessageRequest({ conversation, requester }) {
  try {
    if (!conversation || !requester || conversation.isGroup) return;
    const requesterId = requester._id.toString();
    const convId = conversation._id.toString();

    const recipientIds = (conversation.participants || [])
      .map((p) => (p?._id || p)?.toString())
      .filter((pid) => pid && pid !== requesterId);

    if (recipientIds.length === 0) return;

    const recipients = await User.find({
      _id: { $in: recipientIds },
      "pushTokens.0": { $exists: true },
    })
      .select("pushTokens")
      .lean();

    const payloads = [];
    for (const user of recipients) {
      const uniqueTokens = Array.from(
        new Set((user.pushTokens || []).map((t) => t?.token).filter(isValidExpoPushToken))
      );
      for (const token of uniqueTokens) {
        payloads.push({
          to: token,
          sound: "default",
          priority: "high",
          channelId: "messages",
          title: requester.name || "New message request",
          body: "Sent you a message request",
          data: {
            type: "message",
            conversationId: convId,
            requestStatus: "pending",
          },
        });
      }
    }

    await sendExpoPushMessages(payloads);
  } catch (err) {
    console.error("[Push] notifyMessageRequest error:", err.message);
  }
}
