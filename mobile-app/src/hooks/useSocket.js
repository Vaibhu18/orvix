import { useEffect } from "react";
import { AppState } from "react-native";
import { connectSocket, disconnectSocket } from "../services/socket";
import { useAuthStore } from "../store/useAuthStore";
import { useChatStore } from "../store/useChatStore";
import { useStatusStore } from "../store/useStatusStore";

export function useSocket() {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);

  useEffect(() => {
    if (!user || !token) {
      disconnectSocket();
      return;
    }

    const socket = connectSocket(token);
    const myId = user._id?.toString();

    const onConnect = () => {
      socket.emit("messages:ack-delivered");
    };

    const onPresenceSnapshot = ({ onlineUserIds }) => {
      useChatStore.getState().setOnlineSnapshot(onlineUserIds || []);
    };

    const onPresenceUpdate = (payload) => {
      useChatStore.getState().updatePresence(payload);
    };

    const onUserUpdated = (updatedUser) => {
      useChatStore.getState().updateUserInConversations(updatedUser);
    };

    const onMessageNew = (message) => {
      useChatStore.getState().receiveNewMessage(message);
    };

    const onMessageUpdated = (message) => {
      useChatStore.getState().updateMessage(message);
    };

    const onMessageDeletedEveryone = (payload) => {
      useChatStore.getState().markMessageDeletedEveryone(payload);
    };

    const onMessageDeletedMe = (payload) => {
      useChatStore.getState().removeMessageForMe(payload);
    };

    const onMessageReacted = (payload) => {
      useChatStore.getState().updateMessageReactions(payload);
    };

    const onViewOnceOpened = (payload) => {
      useChatStore.getState().markViewOnceOpened(payload);
    };

    const onMessagesDelivered = (payload) => {
      useChatStore.getState().markMessagesDelivered(payload);
    };

    const onMessagesRead = (payload) => {
      useChatStore.getState().markMessagesRead(payload);
    };

    const onConversationNew = (conv) => {
      useChatStore.getState().upsertConversation(conv);
      socket.emit("conversation:join", conv._id);
    };

    const onConversationUpdated = (conv) => {
      useChatStore.getState().upsertConversation(conv);
    };

    const onConversationRemoved = ({ conversationId }) => {
      useChatStore.getState().removeConversation(conversationId);
    };

    const onChatCleared = ({ conversationId }) => {
      useChatStore.getState().clearChatMessages(conversationId);
    };

    const onTypingStart = ({ conversationId, userId, userName }) => {
      useChatStore
        .getState()
        .setUserTyping({ conversationId, userId, userName, isTyping: true });
    };

    const onTypingStop = ({ conversationId, userId }) => {
      useChatStore
        .getState()
        .setUserTyping({ conversationId, userId, isTyping: false });
    };

    const onStatusNew = (status) => {
      useStatusStore.getState().handleIncomingStatus(status, myId);
    };

    const onStatusViewed = (payload) => {
      useStatusStore.getState().handleStatusViewed(payload);
    };

    const onStatusDeleted = (payload) => {
      useStatusStore.getState().handleStatusDeleted(payload);
    };

    socket.on("connect", onConnect);
    socket.on("presence:snapshot", onPresenceSnapshot);
    socket.on("presence:update", onPresenceUpdate);
    socket.on("user:updated", onUserUpdated);
    socket.on("message:new", onMessageNew);
    socket.on("message:updated", onMessageUpdated);
    socket.on("message:deleted-everyone", onMessageDeletedEveryone);
    socket.on("message:deleted-me", onMessageDeletedMe);
    socket.on("message:reacted", onMessageReacted);
    socket.on("message:view-once-opened", onViewOnceOpened);
    socket.on("messages:delivered", onMessagesDelivered);
    socket.on("messages:read", onMessagesRead);
    socket.on("conversation:new", onConversationNew);
    socket.on("conversation:updated", onConversationUpdated);
    socket.on("conversation:removed", onConversationRemoved);
    socket.on("chat:cleared", onChatCleared);
    socket.on("typing:start", onTypingStart);
    socket.on("typing:stop", onTypingStop);
    socket.on("status:new", onStatusNew);
    socket.on("status:viewed", onStatusViewed);
    socket.on("status:deleted", onStatusDeleted);

    if (socket.connected) {
      socket.emit("messages:ack-delivered");
    }

    const appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        if (!socket.connected) {
          socket.connect();
        } else {
          socket.emit("messages:ack-delivered");
        }
      }
    });

    return () => {
      appStateSub.remove();
      socket.off("connect", onConnect);
      socket.off("presence:snapshot", onPresenceSnapshot);
      socket.off("presence:update", onPresenceUpdate);
      socket.off("user:updated", onUserUpdated);
      socket.off("message:new", onMessageNew);
      socket.off("message:updated", onMessageUpdated);
      socket.off("message:deleted-everyone", onMessageDeletedEveryone);
      socket.off("message:deleted-me", onMessageDeletedMe);
      socket.off("message:reacted", onMessageReacted);
      socket.off("message:view-once-opened", onViewOnceOpened);
      socket.off("messages:delivered", onMessagesDelivered);
      socket.off("messages:read", onMessagesRead);
      socket.off("conversation:new", onConversationNew);
      socket.off("conversation:updated", onConversationUpdated);
      socket.off("conversation:removed", onConversationRemoved);
      socket.off("chat:cleared", onChatCleared);
      socket.off("typing:start", onTypingStart);
      socket.off("typing:stop", onTypingStop);
      socket.off("status:new", onStatusNew);
      socket.off("status:viewed", onStatusViewed);
      socket.off("status:deleted", onStatusDeleted);
    };
  }, [user?._id, token]);
}
