import { format, isToday, isYesterday, differenceInMinutes } from "date-fns";

export function formatMessageTime(dateInput) {
  if (!dateInput) return "";
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  return format(d, "h:mm a");
}

export function formatChatListTime(dateInput) {
  if (!dateInput) return "";
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  if (isToday(d)) return format(d, "h:mm a");
  if (isYesterday(d)) return "Yesterday";
  return format(d, "dd/MM/yyyy");
}

export function formatDateSeparator(dateInput) {
  if (!dateInput) return "";
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  if (isToday(d)) return "TODAY";
  if (isYesterday(d)) return "YESTERDAY";
  return format(d, "MMMM d, yyyy").toUpperCase();
}

export function formatLastSeen(dateInput) {
  if (!dateInput) return "";
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  if (differenceInMinutes(new Date(), d) < 1) return "last seen just now";
  if (isToday(d)) return `last seen today at ${format(d, "h:mm a")}`;
  if (isYesterday(d)) return `last seen yesterday at ${format(d, "h:mm a")}`;
  return `last seen ${format(d, "dd/MM/yyyy")} at ${format(d, "h:mm a")}`;
}

export function formatStatusTime(dateInput) {
  if (!dateInput) return "";
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  if (isToday(d)) return `Today, ${format(d, "h:mm a")}`;
  if (isYesterday(d)) return `Yesterday, ${format(d, "h:mm a")}`;
  return format(d, "dd/MM/yyyy, h:mm a");
}

export function formatCallTime(dateInput) {
  if (!dateInput) return "";
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  if (isToday(d)) return `Today, ${format(d, "h:mm a")}`;
  if (isYesterday(d)) return `Yesterday, ${format(d, "h:mm a")}`;
  return format(d, "MMMM d, h:mm a");
}

export function formatDuration(seconds = 0) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatFileSize(bytes = 0) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val < 10 && idx > 0 ? val.toFixed(1) : Math.round(val)} ${units[idx]}`;
}

export function getOtherParticipant(conversation, currentUserId) {
  if (!conversation || conversation.isGroup) return null;
  const uid = currentUserId?.toString();
  return (
    (conversation.participants || []).find(
      (p) => (p?._id || p)?.toString() !== uid
    ) ||
    conversation.participants?.[0] ||
    null
  );
}

export function getConversationDisplay(conversation, currentUserId) {
  if (!conversation) {
    return { name: "", avatar: "", isOnline: false, lastSeen: null, otherUser: null };
  }
  if (conversation.isGroup) {
    return {
      name: conversation.groupName || "Group",
      avatar: conversation.groupIcon || "",
      isOnline: false,
      lastSeen: null,
      otherUser: null,
    };
  }
  const other = getOtherParticipant(conversation, currentUserId);
  return {
    name: other?.name || "Unknown User",
    avatar: other?.avatar || "",
    isOnline: Boolean(other?.isOnline),
    lastSeen: other?.lastSeen || null,
    otherUser: other,
  };
}

export function getLastMessagePreview(message) {
  if (!message) return "";
  if (message.isDeletedForEveryone) return "This message was deleted";
  if (message.type === "system") return message.text || "";
  if (message.isViewOnce) {
    return message.type === "video" ? "Video (View once)" : "Photo (View once)";
  }
  switch (message.type) {
    case "image":
      return message.text ? `Photo: ${message.text}` : "Photo";
    case "video":
      return message.text ? `Video: ${message.text}` : "Video";
    case "audio":
      return `Voice message${message.duration ? ` (${formatDuration(message.duration)})` : ""}`;
    case "document":
      return message.fileName || "Document";
    default:
      return message.text || "";
  }
}

export function isSameDay(d1, d2) {
  if (!d1 || !d2) return false;
  const a = new Date(d1);
  const b = new Date(d2);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function isMessageWithinEditWindow(message) {
  if (!message || message.type !== "text" || message.isDeletedForEveryone) return false;
  return Date.now() - new Date(message.createdAt).getTime() < 15 * 60 * 1000;
}

export function getInitials(name = "") {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || "")
      .join("") || "?"
  );
}
