/**
 * In-memory multi-tab socket presence tracker.
 * Maps userId -> Set<socketId>
 */
const onlineUsers = new Map();

export function addUserSocket(userId, socketId) {
  const uid = userId.toString();
  if (!onlineUsers.has(uid)) {
    onlineUsers.set(uid, new Set());
  }
  const set = onlineUsers.get(uid);
  const wasOffline = set.size === 0;
  set.add(socketId);
  return wasOffline;
}

export function removeUserSocket(userId, socketId) {
  const uid = userId.toString();
  const set = onlineUsers.get(uid);
  if (!set) return true;
  set.delete(socketId);
  if (set.size === 0) {
    onlineUsers.delete(uid);
    return true;
  }
  return false;
}

export function isUserOnline(userId) {
  const set = onlineUsers.get(userId.toString());
  return Boolean(set && set.size > 0);
}

export function getOnlineUserIds() {
  return Array.from(onlineUsers.keys());
}
