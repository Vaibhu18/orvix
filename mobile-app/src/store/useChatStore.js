import { create } from "zustand";
import { api } from "../services/api";
import { getSocket } from "../services/socket";
import { useAuthStore } from "./useAuthStore";

export const useChatStore = create((set, get) => ({
  conversations: [],
  activeConversationId: null,
  messagesByConv: {},
  hasMoreByConv: {},
  loadingConversations: false,
  loadingMessages: false,
  onlineUserIds: [],
  typingByConv: {},
  replyingTo: null,
  editingMessage: null,
  searchQuery: "",
  activeFilter: "all", // "all" | "unread" | "favorites" | "groups" | "archived"

  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setActiveFilter: (activeFilter) => set({ activeFilter }),
  setReplyingTo: (replyingTo) => set({ replyingTo, editingMessage: null }),
  setEditingMessage: (editingMessage) => set({ editingMessage, replyingTo: null }),
  clearComposerState: () => set({ replyingTo: null, editingMessage: null }),

  reset: () =>
    set({
      conversations: [],
      activeConversationId: null,
      messagesByConv: {},
      hasMoreByConv: {},
      typingByConv: {},
      replyingTo: null,
      editingMessage: null,
      onlineUserIds: [],
    }),

  fetchConversations: async () => {
    set({ loadingConversations: true });
    try {
      const { data } = await api.get("/conversations");
      set({ conversations: data.conversations || [], loadingConversations: false });
    } catch {
      set({ loadingConversations: false });
    }
  },

  openConversation: async (conversationId) => {
    const isCached = Boolean(conversationId && get().messagesByConv[conversationId]);
    set({
      activeConversationId: conversationId,
      replyingTo: null,
      editingMessage: null,
      loadingMessages: conversationId ? !isCached : false,
    });
    if (!conversationId) return;

    const socket = getSocket();
    socket?.emit("conversation:join", conversationId);

    if (!isCached) {
      await get().fetchMessages(conversationId);
    }

    await get().markAsRead(conversationId);
  },

  closeConversation: () =>
    set({
      activeConversationId: null,
      replyingTo: null,
      editingMessage: null,
    }),

  fetchMessages: async (conversationId, before = null) => {
    if (!before) set({ loadingMessages: true });
    try {
      const params = { limit: 50 };
      if (before) params.before = before;
      const { data } = await api.get(`/messages/${conversationId}`, { params });
      set((state) => {
        const existing = before ? state.messagesByConv[conversationId] || [] : [];
        const merged = before ? [...(data.messages || []), ...existing] : data.messages || [];
        const isCurrent = state.activeConversationId === conversationId;
        return {
          messagesByConv: { ...state.messagesByConv, [conversationId]: merged },
          hasMoreByConv: { ...state.hasMoreByConv, [conversationId]: Boolean(data.hasMore) },
          loadingMessages: !before && isCurrent ? false : state.loadingMessages,
        };
      });
    } catch {
      set((state) => ({
        loadingMessages:
          !before && state.activeConversationId === conversationId ? false : state.loadingMessages,
      }));
    }
  },

  startDirectChat: async (recipientId) => {
    const { data } = await api.post("/conversations/direct", { recipientId });
    const conv = data.conversation;
    get().upsertConversation(conv);
    getSocket()?.emit("conversation:join", conv._id);
    return conv;
  },

  createGroup: async ({ groupName, groupDescription, participantIds }) => {
    const { data } = await api.post("/conversations/group", {
      groupName,
      groupDescription,
      participantIds: JSON.stringify(participantIds),
    });
    const conv = data.conversation;
    get().upsertConversation(conv);
    getSocket()?.emit("conversation:join", conv._id);
    return conv;
  },

  upsertConversation: (conv) => {
    if (!conv?._id) return;
    set((state) => {
      const idx = state.conversations.findIndex((c) => c._id === conv._id);
      const next = [...state.conversations];
      if (idx >= 0) {
        next[idx] = { ...next[idx], ...conv };
      } else {
        next.unshift(conv);
      }
      next.sort((a, b) => new Date(b.lastMessageAt || 0) - new Date(a.lastMessageAt || 0));
      return { conversations: next };
    });
  },

  removeConversation: (conversationId) => {
    set((state) => ({
      conversations: state.conversations.filter((c) => c._id !== conversationId),
      activeConversationId:
        state.activeConversationId === conversationId ? null : state.activeConversationId,
    }));
  },

  sendMessage: async (formDataOrPayload, isMultipart = false) => {
    const config = isMultipart
      ? { headers: { "Content-Type": "multipart/form-data" } }
      : undefined;
    const { data } = await api.post("/messages", formDataOrPayload, config);
    const msg = data.message;
    get().receiveNewMessage(msg);
    return msg;
  },

  sendTextMessageOptimistic: async ({ conversationId, text, replyTo = null }) => {
    const me = useAuthStore.getState().user;
    const clientTempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const nowIso = new Date().toISOString();

    const optimisticMsg = {
      _id: clientTempId,
      clientTempId,
      conversationId,
      senderId: me ? { _id: me._id, name: me.name, avatar: me.avatar, email: me.email } : "",
      type: "text",
      text,
      replyTo: replyTo || null,
      reactions: [],
      starredBy: [],
      deliveredTo: [],
      readBy: [],
      viewedBy: [],
      status: "sending",
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    set((state) => {
      const existingList = state.messagesByConv[conversationId] || [];
      const nextConvs = state.conversations.map((c) =>
        c._id === conversationId
          ? { ...c, lastMessage: optimisticMsg, lastMessageAt: nowIso }
          : c
      );
      nextConvs.sort((a, b) => new Date(b.lastMessageAt || 0) - new Date(a.lastMessageAt || 0));
      return {
        messagesByConv: {
          ...state.messagesByConv,
          [conversationId]: [...existingList, optimisticMsg],
        },
        conversations: nextConvs,
      };
    });

    try {
      const { data } = await api.post("/messages", {
        conversationId,
        text,
        replyTo: replyTo?._id || replyTo || null,
        clientTempId,
      });
      get().receiveNewMessage(data.message);
      return data.message;
    } catch (err) {
      set((state) => {
        const list = state.messagesByConv[conversationId] || [];
        return {
          messagesByConv: {
            ...state.messagesByConv,
            [conversationId]: list.filter((m) => m._id !== clientTempId),
          },
        };
      });
      throw err;
    }
  },

  receiveNewMessage: (msg) => {
    if (!msg?.conversationId) return;
    const cid = (msg.conversationId._id || msg.conversationId).toString();
    const myId = useAuthStore.getState().user?._id?.toString();
    const senderId = (msg.senderId?._id || msg.senderId || "").toString();
    const isMine = senderId === myId;
    const isActive = get().activeConversationId === cid;

    set((state) => {
      const existingList = state.messagesByConv[cid] || [];
      const alreadyExistsById = existingList.some((m) => m._id === msg._id);
      const tempIdx = msg.clientTempId
        ? existingList.findIndex(
            (m) =>
              m._id !== msg._id &&
              (m._id === msg.clientTempId || m.clientTempId === msg.clientTempId)
          )
        : -1;

      let nextList;
      if (alreadyExistsById) {
        nextList = existingList
          .filter((m) => m._id === msg._id || !msg.clientTempId || m._id !== msg.clientTempId)
          .map((m) => (m._id === msg._id ? { ...m, ...msg } : m));
      } else if (tempIdx >= 0) {
        nextList = existingList.map((m, idx) => (idx === tempIdx ? msg : m));
      } else {
        nextList = [...existingList, msg];
      }

      const convIdx = state.conversations.findIndex((c) => c._id === cid);
      const nextConvs = [...state.conversations];
      if (convIdx >= 0) {
        const currentConv = nextConvs[convIdx];
        const isBrandNew = !alreadyExistsById && tempIdx < 0;
        const incrementUnread = isBrandNew && !isMine && !isActive && msg.type !== "system";
        nextConvs[convIdx] = {
          ...currentConv,
          lastMessage: msg,
          lastMessageAt: msg.createdAt || new Date().toISOString(),
          unreadCount: isActive ? 0 : (currentConv.unreadCount || 0) + (incrementUnread ? 1 : 0),
        };
        nextConvs.sort((a, b) => new Date(b.lastMessageAt || 0) - new Date(a.lastMessageAt || 0));
      }

      return {
        messagesByConv: { ...state.messagesByConv, [cid]: nextList },
        conversations: nextConvs,
      };
    });

    if (!get().conversations.some((c) => c._id === cid)) {
      get().fetchConversations();
    }

    if (isActive && !isMine && msg.type !== "system") {
      getSocket()?.emit("messages:mark-read", { conversationId: cid });
    }
  },

  updateMessage: (updatedMsg) => {
    const cid = (updatedMsg.conversationId?._id || updatedMsg.conversationId || "").toString();
    set((state) => {
      const list = state.messagesByConv[cid];
      if (!list) return state;
      return {
        messagesByConv: {
          ...state.messagesByConv,
          [cid]: list.map((m) => (m._id === updatedMsg._id ? { ...m, ...updatedMsg } : m)),
        },
      };
    });
  },

  markMessageDeletedEveryone: ({ messageId, conversationId, deletedAt }) => {
    set((state) => {
      const list = state.messagesByConv[conversationId];
      const nextMsgs = list
        ? {
            ...state.messagesByConv,
            [conversationId]: list.map((m) =>
              m._id === messageId
                ? {
                    ...m,
                    isDeletedForEveryone: true,
                    deletedAt,
                    text: "",
                    mediaUrl: "",
                    fileName: "",
                    reactions: [],
                    waveform: [],
                  }
                : m
            ),
          }
        : state.messagesByConv;

      const nextConvs = state.conversations.map((c) => {
        if (c._id === conversationId && c.lastMessage?._id === messageId) {
          return {
            ...c,
            lastMessage: { ...c.lastMessage, isDeletedForEveryone: true, text: "", mediaUrl: "" },
          };
        }
        return c;
      });
      return { messagesByConv: nextMsgs, conversations: nextConvs };
    });
  },

  removeMessageForMe: ({ messageId, conversationId }) => {
    set((state) => {
      const list = state.messagesByConv[conversationId];
      if (!list) return state;
      return {
        messagesByConv: {
          ...state.messagesByConv,
          [conversationId]: list.filter((m) => m._id !== messageId),
        },
      };
    });
  },

  updateMessageReactions: ({ messageId, conversationId, reactions }) => {
    set((state) => {
      const list = state.messagesByConv[conversationId];
      if (!list) return state;
      return {
        messagesByConv: {
          ...state.messagesByConv,
          [conversationId]: list.map((m) => (m._id === messageId ? { ...m, reactions } : m)),
        },
      };
    });
  },

  markViewOnceOpened: ({ messageId, conversationId, userId, viewedAt }) => {
    set((state) => {
      const list = state.messagesByConv[conversationId];
      if (!list) return state;
      const myId = useAuthStore.getState().user?._id?.toString();
      return {
        messagesByConv: {
          ...state.messagesByConv,
          [conversationId]: list.map((m) => {
            if (m._id !== messageId) return m;
            const viewedBy = [...(m.viewedBy || []), { userId, at: viewedAt }];
            return {
              ...m,
              viewedBy,
              viewOnceOpened: userId === myId ? true : m.viewOnceOpened,
              mediaUrl: userId === myId ? "" : m.mediaUrl,
            };
          }),
        },
      };
    });
  },

  toggleStarLocal: (conversationId, messageId, isStarred) => {
    const myId = useAuthStore.getState().user?._id?.toString();
    set((state) => {
      const list = state.messagesByConv[conversationId];
      if (!list) return state;
      return {
        messagesByConv: {
          ...state.messagesByConv,
          [conversationId]: list.map((m) => {
            if (m._id !== messageId) return m;
            const existing = (m.starredBy || []).map((id) => (id?._id || id).toString());
            const next = isStarred
              ? Array.from(new Set([...existing, myId]))
              : existing.filter((id) => id !== myId);
            return { ...m, starredBy: next };
          }),
        },
      };
    });
  },

  markMessagesDelivered: ({ conversationId, userId, messageIds, at }) => {
    set((state) => {
      const list = state.messagesByConv[conversationId];
      if (!list) return state;
      const idSet = new Set(messageIds);
      return {
        messagesByConv: {
          ...state.messagesByConv,
          [conversationId]: list.map((m) => {
            if (!idSet.has(m._id)) return m;
            const deliveredTo = m.deliveredTo || [];
            const exists = deliveredTo.some(
              (d) => (d.userId?._id || d.userId)?.toString() === userId
            );
            return {
              ...m,
              status: m.status === "sent" ? "delivered" : m.status,
              deliveredTo: exists ? deliveredTo : [...deliveredTo, { userId, at }],
            };
          }),
        },
      };
    });
  },

  markMessagesRead: ({ conversationId, userId, messageIds, at }) => {
    set((state) => {
      const list = state.messagesByConv[conversationId];
      if (!list) return state;
      const idSet = new Set(messageIds);
      return {
        messagesByConv: {
          ...state.messagesByConv,
          [conversationId]: list.map((m) => {
            if (!idSet.has(m._id)) return m;
            const readBy = m.readBy || [];
            const exists = readBy.some(
              (r) => (r.userId?._id || r.userId)?.toString() === userId
            );
            return {
              ...m,
              status: "read",
              readBy: exists ? readBy : [...readBy, { userId, at }],
            };
          }),
        },
      };
    });
  },

  markAsRead: async (conversationId) => {
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c._id === conversationId ? { ...c, unreadCount: 0 } : c
      ),
    }));
    const user = useAuthStore.getState().user;
    if (user?.markedUnreadChats?.includes(conversationId)) {
      useAuthStore.getState().updateUserPreferences({
        markedUnreadChats: user.markedUnreadChats.filter((id) => id !== conversationId),
      });
    }
    try {
      await api.post(`/messages/${conversationId}/read`);
    } catch {
      // non-fatal
    }
  },

  clearChatMessages: (conversationId) => {
    set((state) => ({
      messagesByConv: { ...state.messagesByConv, [conversationId]: [] },
      conversations: state.conversations.map((c) =>
        c._id === conversationId ? { ...c, lastMessage: null, unreadCount: 0 } : c
      ),
    }));
  },

  setOnlineSnapshot: (onlineUserIds) => {
    set((state) => {
      const onlineSet = new Set(onlineUserIds);
      const conversations = state.conversations.map((c) => ({
        ...c,
        participants: (c.participants || []).map((p) => ({
          ...p,
          isOnline: onlineSet.has(p._id?.toString()),
        })),
      }));
      return { onlineUserIds, conversations };
    });
  },

  updatePresence: ({ userId, isOnline, lastSeen }) => {
    set((state) => {
      const nextOnline = new Set(state.onlineUserIds);
      if (isOnline) nextOnline.add(userId);
      else nextOnline.delete(userId);

      const conversations = state.conversations.map((c) => ({
        ...c,
        participants: (c.participants || []).map((p) =>
          p._id?.toString() === userId
            ? { ...p, isOnline, lastSeen: lastSeen || p.lastSeen }
            : p
        ),
      }));
      return { onlineUserIds: Array.from(nextOnline), conversations };
    });
  },

  updateUserInConversations: (updatedUser) => {
    set((state) => ({
      conversations: state.conversations.map((c) => ({
        ...c,
        participants: (c.participants || []).map((p) =>
          p._id?.toString() === updatedUser._id?.toString() ? { ...p, ...updatedUser } : p
        ),
      })),
    }));
  },

  setUserTyping: ({ conversationId, userId, userName, isTyping }) => {
    set((state) => {
      const current = state.typingByConv[conversationId] || [];
      let next;
      if (isTyping) {
        if (current.some((t) => t.userId === userId)) next = current;
        else next = [...current, { userId, userName }];
      } else {
        next = current.filter((t) => t.userId !== userId);
      }
      return { typingByConv: { ...state.typingByConv, [conversationId]: next } };
    });
  },
}));
