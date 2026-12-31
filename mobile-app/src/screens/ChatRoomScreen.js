import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  Modal,
  ActivityIndicator,
  Alert,
  Linking,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useAuthStore } from "../store/useAuthStore";
import { useChatStore } from "../store/useChatStore";
import { useCallStore } from "../store/useCallStore";
import { useUIStore, useColors } from "../store/useUIStore";
import { api } from "../services/api";
import { getSocket } from "../services/socket";
import { toast } from "../store/useToastStore";
import { UserAvatar } from "../components/common/UserAvatar";
import { MessageTicks } from "../components/common/MessageTicks";
import { AttachmentPreviewModal } from "../components/chat/AttachmentPreviewModal";
import { ForwardModal } from "../components/chat/ForwardModal";
import { ViewOnceModal } from "../components/chat/ViewOnceModal";
import { SearchMessagesModal } from "../components/chat/SearchMessagesModal";
import {
  formatDateSeparator,
  formatDuration,
  formatFileSize,
  formatLastSeen,
  formatMessageTime,
  getConversationDisplay,
  isMessageWithinEditWindow,
  isSameDay,
} from "../lib/formatters";

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const WALLPAPER_DARK = require("../../assets/wallpaper-dark.png");
const WALLPAPER_LIGHT = require("../../assets/wallpaper-light.jpg");

export function ChatRoomScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const conversationId = route.params?.conversationId;
  const colors = useColors();
  const theme = useUIStore((s) => s.theme);

  const user = useAuthStore((s) => s.user);
  const myId = user?._id?.toString();

  const conversations = useChatStore((s) => s.conversations);
  const messagesByConv = useChatStore((s) => s.messagesByConv);
  const hasMoreByConv = useChatStore((s) => s.hasMoreByConv);
  const loadingMessages = useChatStore((s) => s.loadingMessages);
  const typingByConv = useChatStore((s) => s.typingByConv);
  const replyingTo = useChatStore((s) => s.replyingTo);
  const editingMessage = useChatStore((s) => s.editingMessage);
  const openConversation = useChatStore((s) => s.openConversation);
  const closeConversation = useChatStore((s) => s.closeConversation);
  const fetchMessages = useChatStore((s) => s.fetchMessages);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const sendTextMessageOptimistic = useChatStore((s) => s.sendTextMessageOptimistic);
  const updateMessage = useChatStore((s) => s.updateMessage);
  const upsertConversation = useChatStore((s) => s.upsertConversation);
  const removeConversation = useChatStore((s) => s.removeConversation);
  const setReplyingTo = useChatStore((s) => s.setReplyingTo);
  const setEditingMessage = useChatStore((s) => s.setEditingMessage);
  const clearComposerState = useChatStore((s) => s.clearComposerState);
  const toggleStarLocal = useChatStore((s) => s.toggleStarLocal);
  const startCall = useCallStore((s) => s.handlers.startCall);

  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [selectedMsg, setSelectedMsg] = useState(null);
  const [forwardMsg, setForwardMsg] = useState(null);
  const [viewOnceMsg, setViewOnceMsg] = useState(null);
  const [infoMsg, setInfoMsg] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [highlightId, setHighlightId] = useState(null);
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const flatListRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const isTypingRef = useRef(false);

  const conversation = useMemo(
    () => conversations.find((c) => c._id === conversationId) || null,
    [conversations, conversationId]
  );
  const display = useMemo(
    () => getConversationDisplay(conversation, myId),
    [conversation, myId]
  );
  const messages = messagesByConv[conversationId] || [];
  const hasMore = Boolean(hasMoreByConv[conversationId]);
  const typingList = typingByConv[conversationId] || [];

  const isGroupAdmin = useMemo(() => {
    if (!conversation?.isGroup) return false;
    return (conversation.admins || []).some((a) => (a?._id || a)?.toString() === myId);
  }, [conversation, myId]);

  const requestStatus =
    conversation && !conversation.isGroup ? conversation.requestStatus || "accepted" : "accepted";
  const requesterId = (conversation?.requestedBy?._id || conversation?.requestedBy || "").toString();
  const isRequestLocked = requestStatus !== "accepted";
  const isIncomingRequest = requestStatus === "pending" && requesterId !== myId;
  const isOutgoingRequest = requestStatus === "pending" && requesterId === myId;
  const [requestBusy, setRequestBusy] = useState(false);

  const handleAcceptRequest = async () => {
    setRequestBusy(true);
    try {
      const { data } = await api.post(`/conversations/${conversationId}/request/accept`);
      upsertConversation(data.conversation);
      toast.success("Message request accepted!");
    } catch (err) {
      toast.error(err.userMessage || "Could not accept request");
    } finally {
      setRequestBusy(false);
    }
  };

  const handleDeclineRequest = async () => {
    Alert.alert("Decline request", `Decline message request from ${display.name}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Decline",
        style: "destructive",
        onPress: async () => {
          setRequestBusy(true);
          try {
            await api.post(`/conversations/${conversationId}/request/decline`);
            removeConversation(conversationId);
            toast.info("Message request declined");
            navigation.goBack();
          } catch (err) {
            toast.error(err.userMessage || "Could not decline request");
          } finally {
            setRequestBusy(false);
          }
        },
      },
    ]);
  };

  useEffect(() => {
    if (!conversationId) return;
    openConversation(conversationId);
    return () => {
      if (isTypingRef.current) {
        getSocket()?.emit("typing:stop", { conversationId });
        isTypingRef.current = false;
      }
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      closeConversation();
    };
  }, [conversationId]);

  useEffect(() => {
    if (editingMessage) {
      setText(editingMessage.text || "");
    }
  }, [editingMessage]);

  const rows = useMemo(() => {
    const output = [];
    for (let i = 0; i < messages.length; i += 1) {
      const msg = messages[i];
      const prev = messages[i - 1];
      if (!prev || !isSameDay(prev.createdAt, msg.createdAt)) {
        output.push({
          _id: `sep-${msg.createdAt}-${i}`,
          __kind: "separator",
          label: formatDateSeparator(msg.createdAt),
        });
      }
      output.push({ ...msg, __kind: "message" });
    }
    return output;
  }, [messages]);

  const emitTyping = (value) => {
    const socket = getSocket();
    if (!socket || !conversationId) return;

    if (value.trim().length > 0) {
      if (!isTypingRef.current) {
        isTypingRef.current = true;
        socket.emit("typing:start", { conversationId });
      }
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        isTypingRef.current = false;
        socket.emit("typing:stop", { conversationId });
      }, 2200);
    } else if (isTypingRef.current) {
      isTypingRef.current = false;
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      socket.emit("typing:stop", { conversationId });
    }
  };

  const handleChangeText = (val) => {
    setText(val);
    if (!editingMessage) emitTyping(val);
  };

  const handleCall = (callType) => {
    if (!conversation) return;
    if (isRequestLocked) {
      toast.info("Calling is disabled until the message request is accepted.");
      return;
    }
    const targetUsers = (conversation.participants || []).filter(
      (p) => (p?._id || p)?.toString() !== myId
    );
    if (targetUsers.length === 0) {
      toast.info("No other participants in this chat to call.");
      return;
    }
    startCall?.({
      targetUsers,
      conversationId: conversation._id,
      callType,
      isGroupCall: Boolean(conversation.isGroup),
    });
  };

  const handlePickMedia = async () => {
    setAttachOpen(false);
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      toast.error("Photo library permission is required.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    if (asset.fileSize && asset.fileSize > MAX_UPLOAD_BYTES) {
      toast.error("File must be smaller than 50 MB.");
      return;
    }
    const isVideo = asset.type === "video";
    setPendingFile({
      uri: asset.uri,
      name: asset.fileName || `${isVideo ? "video" : "photo"}-${Date.now()}.${isVideo ? "mp4" : "jpg"}`,
      mimeType: asset.mimeType || (isVideo ? "video/mp4" : "image/jpeg"),
      size: asset.fileSize || 0,
    });
  };

  const handleOpenCamera = async () => {
    setAttachOpen(false);
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== "granted") {
      toast.error("Camera permission is required.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images", "videos"],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    if (asset.fileSize && asset.fileSize > MAX_UPLOAD_BYTES) {
      toast.error("File must be smaller than 50 MB.");
      return;
    }
    const isVideo = asset.type === "video";
    setPendingFile({
      uri: asset.uri,
      name: asset.fileName || `camera-${Date.now()}.${isVideo ? "mp4" : "jpg"}`,
      mimeType: asset.mimeType || (isVideo ? "video/mp4" : "image/jpeg"),
      size: asset.fileSize || 0,
    });
  };

  const handlePickDocument = async () => {
    setAttachOpen(false);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "*/*",
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      if (asset.size && asset.size > MAX_UPLOAD_BYTES) {
        toast.error("File must be smaller than 50 MB.");
        return;
      }
      setPendingFile({
        uri: asset.uri,
        name: asset.name || `document-${Date.now()}`,
        mimeType: asset.mimeType || "application/octet-stream",
        size: asset.size || 0,
      });
    } catch {
      toast.error("Could not open document picker.");
    }
  };

  const handleSendAttachment = async ({ file, caption, isViewOnce }) => {
    if (!conversationId || uploadingFile) return;
    setUploadingFile(true);
    try {
      const fd = new FormData();
      fd.append("conversationId", conversationId);
      fd.append("file", {
        uri: file.uri,
        name: file.name,
        type: file.mimeType || "application/octet-stream",
      });
      if (caption) fd.append("text", caption);
      if (isViewOnce) fd.append("isViewOnce", "true");
      if (replyingTo?._id) fd.append("replyTo", replyingTo._id);

      await sendMessage(fd, true);
      setPendingFile(null);
      clearComposerState();
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 80);
    } catch (err) {
      toast.error(err.userMessage || "Failed to upload file.");
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSend = async () => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setAttachOpen(false);
    if (isTypingRef.current) {
      isTypingRef.current = false;
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      getSocket()?.emit("typing:stop", { conversationId });
    }

    if (editingMessage) {
      setSending(true);
      try {
        const { data } = await api.patch(`/messages/${editingMessage._id}/edit`, {
          text: trimmed,
        });
        updateMessage(data.message);
        clearComposerState();
        setText("");
      } catch (err) {
        toast.error(err.userMessage || "Failed to edit message");
      } finally {
        setSending(false);
      }
      return;
    }

    const currentReply = replyingTo;
    setText("");
    clearComposerState();
    try {
      await sendTextMessageOptimistic({
        conversationId,
        text: trimmed,
        replyTo: currentReply,
      });
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 60);
    } catch (err) {
      toast.error(err.userMessage || "Failed to send message");
      setText(trimmed);
    }
  };

  const handleLoadOlder = async () => {
    if (!hasMore || loadingOlder || messages.length === 0) return;
    setLoadingOlder(true);
    await fetchMessages(conversationId, messages[0].createdAt);
    setLoadingOlder(false);
  };

  const handleReact = async (msg, emoji) => {
    setSelectedMsg(null);
    try {
      await api.post(`/messages/${msg._id}/react`, { emoji });
    } catch (err) {
      toast.error(err.userMessage || "Failed to react");
    }
  };

  const handleCopy = async (msg) => {
    setSelectedMsg(null);
    const content = msg?.text || msg?.fileName || "";
    if (!content) return;
    await Clipboard.setStringAsync(content);
    toast.success("Copied to clipboard");
  };

  const handleToggleStar = async (msg) => {
    setSelectedMsg(null);
    try {
      const { data } = await api.post(`/messages/${msg._id}/star`);
      toggleStarLocal(conversationId, msg._id, data.isStarred);
      toast.success(data.isStarred ? "Message starred" : "Removed from starred");
    } catch {
      toast.error("Failed to update star");
    }
  };

  const handleDelete = (msg, scope) => {
    setSelectedMsg(null);
    Alert.alert(
      scope === "everyone" ? "Delete for everyone" : "Delete for me",
      scope === "everyone"
        ? "This message will be deleted for everyone in this chat."
        : "Remove this message from your view?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await api.delete(`/messages/${msg._id}`, { params: { scope } });
            } catch (err) {
              toast.error(err.userMessage || "Failed to delete message");
            }
          },
        },
      ]
    );
  };

  const handleJumpToMessage = (targetMsg) => {
    const idx = rows.findIndex((r) => r._id === targetMsg._id);
    if (idx >= 0) {
      setHighlightId(targetMsg._id);
      flatListRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.5 });
      setTimeout(() => setHighlightId(null), 1800);
    } else {
      toast.info("Load earlier messages to view that message.");
    }
  };

  const statusText = useMemo(() => {
    if (typingList.length > 0) {
      return conversation?.isGroup
        ? `${typingList.map((t) => t.userName).join(", ")} typing...`
        : "typing...";
    }
    if (conversation?.isGroup) {
      const count = conversation.participants?.length || 0;
      return `${count} participant${count === 1 ? "" : "s"}`;
    }
    if (display.isOnline) return "online";
    return formatLastSeen(display.lastSeen) || "offline";
  }, [typingList, conversation, display]);

  const renderRow = ({ item }) => {
    if (item.__kind === "separator") {
      return (
        <View style={styles.sepWrap}>
          <View style={[styles.sepPill, { backgroundColor: colors.systemBg }]}>
            <Text style={[styles.sepText, { color: colors.textSecondary }]}>
              {item.label}
            </Text>
          </View>
        </View>
      );
    }

    if (item.type === "system") {
      return (
        <View style={styles.sepWrap}>
          <View style={[styles.systemPill, { backgroundColor: colors.systemBg }]}>
            <Text style={[styles.systemText, { color: colors.textSecondary }]}>
              {item.text}
            </Text>
          </View>
        </View>
      );
    }

    const senderId = (item.senderId?._id || item.senderId || "").toString();
    const isMine = senderId === myId;
    const isStarred = (item.starredBy || []).some(
      (id) => (id?._id || id)?.toString() === myId
    );
    const isHighlighted = highlightId === item._id;
    const reactionsMap = (item.reactions || []).reduce((acc, r) => {
      acc[r.emoji] = (acc[r.emoji] || 0) + 1;
      return acc;
    }, {});
    const reactionEntries = Object.entries(reactionsMap);

    return (
      <View
        style={[
          styles.bubbleRow,
          { justifyContent: isMine ? "flex-end" : "flex-start" },
          isHighlighted && { backgroundColor: "rgba(120,24,248,0.22)", borderRadius: 10 },
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.88}
          onLongPress={() => {
            if (!item.isDeletedForEveryone && item.status !== "sending") {
              setSelectedMsg(item);
            }
          }}
          style={[
            styles.bubble,
            {
              backgroundColor: isMine ? colors.bubbleOut : colors.bubbleIn,
              borderTopRightRadius: isMine ? 4 : 14,
              borderTopLeftRadius: isMine ? 14 : 4,
            },
          ]}
        >
          {item.isForwarded && !item.isDeletedForEveryone && (
            <View style={styles.forwardedRow}>
              <Ionicons name="arrow-redo-outline" size={11} color={colors.bubbleMeta} />
              <Text style={[styles.forwardedText, { color: colors.bubbleMeta }]}>
                Forwarded
              </Text>
            </View>
          )}

          {conversation?.isGroup && !isMine && !item.isDeletedForEveryone && (
            <Text style={[styles.senderName, { color: colors.primary }]}>
              {item.senderId?.name || "Member"}
            </Text>
          )}

          {item.replyTo && !item.isDeletedForEveryone && (
            <View
              style={[
                styles.replyBox,
                {
                  borderLeftColor: colors.primary,
                  backgroundColor:
                    theme === "dark" ? "rgba(0,0,0,0.22)" : "rgba(0,0,0,0.05)",
                },
              ]}
            >
              <Text style={[styles.replySender, { color: colors.primary }]} numberOfLines={1}>
                {item.replyTo.senderId?.name || "Message"}
              </Text>
              <Text
                style={[styles.replyText, { color: colors.textSecondary }]}
                numberOfLines={1}
              >
                {item.replyTo.isDeletedForEveryone
                  ? "This message was deleted"
                  : item.replyTo.isViewOnce
                  ? "View once media"
                  : item.replyTo.text || item.replyTo.fileName || `[${item.replyTo.type}]`}
              </Text>
            </View>
          )}

          {item.isDeletedForEveryone ? (
            <View style={styles.deletedRow}>
              <Ionicons name="ban-outline" size={14} color={colors.bubbleMeta} />
              <Text style={[styles.deletedText, { color: colors.bubbleMeta }]}>
                This message was deleted
              </Text>
            </View>
          ) : item.isViewOnce ? (
            <TouchableOpacity
              disabled={isMine || item.viewOnceOpened}
              onPress={() => setViewOnceMsg(item)}
              style={styles.mediaStub}
            >
              <View
                style={[
                  styles.voBadge,
                  {
                    borderColor: item.viewOnceOpened ? colors.bubbleMeta : colors.primary,
                    opacity: item.viewOnceOpened ? 0.6 : 1,
                  },
                ]}
              >
                <Text
                  style={{
                    color: item.viewOnceOpened ? colors.bubbleMeta : colors.primary,
                    fontSize: 11,
                    fontWeight: "700",
                  }}
                >
                  1
                </Text>
              </View>
              <Text
                style={[
                  styles.msgText,
                  {
                    color: item.viewOnceOpened ? colors.bubbleMeta : colors.text,
                    fontStyle: item.viewOnceOpened ? "italic" : "normal",
                  },
                ]}
              >
                {isMine
                  ? `View-once ${item.type === "video" ? "video" : "photo"}`
                  : item.viewOnceOpened
                  ? "Opened"
                  : `Tap to view ${item.type === "video" ? "video" : "photo"}`}
              </Text>
            </TouchableOpacity>
          ) : item.type === "image" && item.mediaUrl ? (
            <TouchableOpacity onPress={() => setLightboxUrl(item.mediaUrl)}>
              <Image source={{ uri: item.mediaUrl }} style={styles.mediaImage} />
              {item.text ? (
                <Text style={[styles.msgText, { color: colors.text, marginTop: 6 }]}>
                  {item.text}
                </Text>
              ) : null}
            </TouchableOpacity>
          ) : item.type === "video" && item.mediaUrl ? (
            <TouchableOpacity
              onPress={() => Linking.openURL(item.mediaUrl)}
              style={styles.docCard}
            >
              <Ionicons name="play-circle" size={32} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.msgText, { color: colors.text }]} numberOfLines={1}>
                  {item.fileName || "Video"}
                </Text>
                <Text style={[styles.docMeta, { color: colors.bubbleMeta }]}>
                  Tap to play {item.fileSize ? `• ${formatFileSize(item.fileSize)}` : ""}
                </Text>
                {item.text ? (
                  <Text style={[styles.msgText, { color: colors.text, marginTop: 4 }]}>
                    {item.text}
                  </Text>
                ) : null}
              </View>
            </TouchableOpacity>
          ) : item.type === "audio" ? (
            <TouchableOpacity
              disabled={!item.mediaUrl}
              onPress={() => item.mediaUrl && Linking.openURL(item.mediaUrl)}
              style={styles.mediaStub}
            >
              <Ionicons name="mic-outline" size={18} color={colors.primary} />
              <Text style={[styles.msgText, { color: colors.text }]}>
                Voice note ({formatDuration(item.duration)})
              </Text>
            </TouchableOpacity>
          ) : item.type === "document" ? (
            <TouchableOpacity
              disabled={!item.mediaUrl}
              onPress={() => item.mediaUrl && Linking.openURL(item.mediaUrl)}
              style={[
                styles.docCard,
                {
                  backgroundColor:
                    theme === "dark" ? "rgba(0,0,0,0.22)" : "rgba(0,0,0,0.05)",
                },
              ]}
            >
              <Ionicons name="document-text" size={28} color={colors.secondary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.msgText, { color: colors.text }]} numberOfLines={2}>
                  {item.fileName || "Document"}
                </Text>
                <Text style={[styles.docMeta, { color: colors.bubbleMeta }]}>
                  {formatFileSize(item.fileSize || 0)} • Tap to open
                </Text>
                {item.text ? (
                  <Text style={[styles.msgText, { color: colors.text, marginTop: 4 }]}>
                    {item.text}
                  </Text>
                ) : null}
              </View>
              <Ionicons name="download-outline" size={18} color={colors.bubbleMeta} />
            </TouchableOpacity>
          ) : (
            <Text style={[styles.msgText, { color: colors.text }]}>{item.text}</Text>
          )}

          <View style={styles.metaRow}>
            {isStarred && (
              <Ionicons name="star" size={10} color={colors.bubbleMeta} />
            )}
            {item.isEdited && !item.isDeletedForEveryone && (
              <Text style={[styles.metaText, { color: colors.bubbleMeta }]}>edited</Text>
            )}
            <Text style={[styles.metaText, { color: colors.bubbleMeta }]}>
              {formatMessageTime(item.createdAt)}
            </Text>
            {isMine && !item.isDeletedForEveryone && (
              <MessageTicks message={item} size={14} />
            )}
          </View>

          {reactionEntries.length > 0 && (
            <View
              style={[
                styles.reactionsRow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  alignSelf: isMine ? "flex-end" : "flex-start",
                },
              ]}
            >
              {reactionEntries.map(([emoji, count]) => (
                <Text key={emoji} style={[styles.reactionText, { color: colors.text }]}>
                  {emoji}
                  {count > 1 ? ` ${count}` : ""}
                </Text>
              ))}
            </View>
          )}
        </TouchableOpacity>
      </View>
    );
  };

  const canEditSelected =
    selectedMsg &&
    (selectedMsg.senderId?._id || selectedMsg.senderId)?.toString() === myId &&
    isMessageWithinEditWindow(selectedMsg);

  const canDeleteEveryoneSelected =
    selectedMsg &&
    ((selectedMsg.senderId?._id || selectedMsg.senderId)?.toString() === myId || isGroupAdmin);

  return (
    <SafeAreaView edges={["top"]} style={[styles.container, { backgroundColor: colors.header }]}>
      <View
        style={[
          styles.header,
          { backgroundColor: colors.header, borderBottomColor: colors.border },
        ]}
      >
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.icon} />
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => navigation.navigate("Info", { conversationId })}
          style={styles.headerProfile}
        >
          <UserAvatar
            src={display.avatar}
            name={display.name}
            isGroup={conversation?.isGroup}
            size="sm"
            showOnline={!conversation?.isGroup}
            isOnline={display.isOnline}
          />
          <View style={styles.headerInfo}>
            <Text style={[styles.headerName, { color: colors.text }]} numberOfLines={1}>
              {display.name || "Chat"}
            </Text>
            <Text
              style={[
                styles.headerStatus,
                {
                  color:
                    typingList.length > 0 || display.isOnline
                      ? colors.primary
                      : colors.textSecondary,
                },
              ]}
              numberOfLines={1}
            >
              {statusText}
            </Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => handleCall("video")}
          style={styles.headerAction}
        >
          <Ionicons name="videocam-outline" size={22} color={colors.icon} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => handleCall("voice")}
          style={styles.headerAction}
        >
          <Ionicons name="call-outline" size={20} color={colors.icon} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setSearchOpen(true)}
          style={styles.headerAction}
        >
          <Ionicons name="search-outline" size={20} color={colors.icon} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => navigation.navigate("Info", { conversationId })}
          style={styles.headerAction}
        >
          <Ionicons name="ellipsis-vertical" size={18} color={colors.icon} />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: colors.chatBg }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ImageBackground
          source={theme === "dark" ? WALLPAPER_DARK : WALLPAPER_LIGHT}
          resizeMode="repeat"
          imageStyle={{ opacity: colors.wallpaperOpacity }}
          style={{ flex: 1, backgroundColor: colors.chatBg }}
        >
          {loadingMessages ? (
            <View style={styles.center}>
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : (
            <FlatList
              ref={flatListRef}
              data={rows}
              keyExtractor={(item) => item._id}
              renderItem={renderRow}
              contentContainerStyle={styles.listContent}
              onScrollToIndexFailed={() => {}}
              onContentSizeChange={() => {
                if (!loadingOlder && !highlightId) {
                  flatListRef.current?.scrollToEnd({ animated: false });
                }
              }}
              ListHeaderComponent={
                hasMore ? (
                  <TouchableOpacity
                    disabled={loadingOlder}
                    onPress={handleLoadOlder}
                    style={[styles.loadOlderBtn, { backgroundColor: colors.systemBg }]}
                  >
                    <Text style={[styles.loadOlderText, { color: colors.primary }]}>
                      {loadingOlder ? "Loading..." : "Load earlier messages"}
                    </Text>
                  </TouchableOpacity>
                ) : null
              }
            />
          )}
        </ImageBackground>

        {attachOpen && (
          <View
            style={[
              styles.attachMenu,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <TouchableOpacity onPress={handlePickMedia} style={styles.attachOption}>
              <View style={[styles.attachIconCircle, { backgroundColor: "#0ea5e922" }]}>
                <Ionicons name="image-outline" size={22} color="#0ea5e9" />
              </View>
              <Text style={[styles.attachLabel, { color: colors.text }]}>Photos &amp; videos</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handlePickDocument} style={styles.attachOption}>
              <View style={[styles.attachIconCircle, { backgroundColor: "#7818f822" }]}>
                <Ionicons name="document-text-outline" size={22} color="#7818f8" />
              </View>
              <Text style={[styles.attachLabel, { color: colors.text }]}>Document</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleOpenCamera} style={styles.attachOption}>
              <View style={[styles.attachIconCircle, { backgroundColor: "#f43f5e22" }]}>
                <Ionicons name="camera-outline" size={22} color="#f43f5e" />
              </View>
              <Text style={[styles.attachLabel, { color: colors.text }]}>Camera</Text>
            </TouchableOpacity>
          </View>
        )}

        {(replyingTo || editingMessage) && (
          <View
            style={[
              styles.composerBanner,
              {
                backgroundColor: colors.header,
                borderTopColor: colors.border,
                borderLeftColor: colors.primary,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.bannerLabel, { color: colors.primary }]}>
                {editingMessage
                  ? "Editing message"
                  : `Replying to ${replyingTo?.senderId?.name || "message"}`}
              </Text>
              <Text style={[styles.bannerText, { color: colors.textSecondary }]} numberOfLines={1}>
                {editingMessage
                  ? editingMessage.text
                  : replyingTo?.isViewOnce
                  ? "View once media"
                  : replyingTo?.text || replyingTo?.fileName || `[${replyingTo?.type}]`}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                clearComposerState();
                if (editingMessage) setText("");
              }}
              style={{ padding: 4 }}
            >
              <Ionicons name="close" size={20} color={colors.icon} />
            </TouchableOpacity>
          </View>
        )}

        {isRequestLocked ? (
          <SafeAreaView
            edges={["bottom"]}
            style={[
              styles.requestBar,
              { backgroundColor: colors.header, borderTopColor: colors.border },
            ]}
          >
            {isIncomingRequest ? (
              <>
                <Text style={[styles.requestTitle, { color: colors.text }]}>
                  Message request from {display.name}
                </Text>
                <Text style={[styles.requestDesc, { color: colors.textSecondary }]}>
                  Accept this request to allow messaging and calling with {display.name}.
                </Text>
                <View style={styles.requestBtns}>
                  <TouchableOpacity
                    disabled={requestBusy}
                    onPress={handleDeclineRequest}
                    style={[
                      styles.reqBtn,
                      { borderColor: colors.dangerColor, borderWidth: 1 },
                    ]}
                  >
                    <Text style={[styles.reqBtnText, { color: colors.dangerColor }]}>
                      Decline
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={requestBusy}
                    onPress={handleAcceptRequest}
                    style={[styles.reqBtn, { backgroundColor: colors.primary }]}
                  >
                    <Text style={[styles.reqBtnText, { color: "#FFFFFF" }]}>
                      {requestBusy ? "Accepting..." : "Accept"}
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : isOutgoingRequest ? (
              <>
                <Text style={[styles.requestTitle, { color: colors.text }]}>
                  Message request sent
                </Text>
                <Text style={[styles.requestDesc, { color: colors.textSecondary }]}>
                  You can message or call {display.name} once they accept your request.
                </Text>
              </>
            ) : (
              <>
                <Text style={[styles.requestTitle, { color: colors.dangerColor }]}>
                  Request declined
                </Text>
                <Text style={[styles.requestDesc, { color: colors.textSecondary }]}>
                  Messaging is disabled because this request was declined.
                </Text>
              </>
            )}
          </SafeAreaView>
        ) : (
          <SafeAreaView
            edges={["bottom"]}
            style={[
              styles.composerWrap,
              { backgroundColor: colors.header, borderTopColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.inputPill,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.inputBorder,
                },
              ]}
            >
              <TextInput
                value={text}
                onChangeText={handleChangeText}
                onFocus={() => setAttachOpen(false)}
                placeholder="Message"
                placeholderTextColor={colors.textSecondary}
                multiline
                maxLength={4000}
                style={[styles.composerInput, { color: colors.text }]}
              />
              <TouchableOpacity
                onPress={() => setAttachOpen((v) => !v)}
                style={styles.pillIconBtn}
              >
                <Ionicons name="attach" size={22} color={colors.icon} />
              </TouchableOpacity>
              {!text.trim() && !editingMessage && (
                <TouchableOpacity onPress={handleOpenCamera} style={styles.pillIconBtn}>
                  <Ionicons name="camera-outline" size={21} color={colors.icon} />
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              activeOpacity={0.85}
              disabled={!text.trim() || sending}
              onPress={handleSend}
              style={[
                styles.sendBtn,
                {
                  backgroundColor: text.trim() ? colors.primary : colors.search,
                },
              ]}
            >
              <Ionicons
                name={editingMessage ? "checkmark" : "send"}
                size={19}
                color={text.trim() ? "#FFFFFF" : colors.textSecondary}
              />
            </TouchableOpacity>
          </SafeAreaView>
        )}
      </KeyboardAvoidingView>

      {/* Long-press Message Action Sheet */}
      <Modal
        transparent
        visible={Boolean(selectedMsg)}
        animationType="fade"
        onRequestClose={() => setSelectedMsg(null)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setSelectedMsg(null)}
          style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}
        >
          <View
            style={[
              styles.actionSheet,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={[styles.reactionPicker, { borderBottomColor: colors.border }]}>
              {QUICK_REACTIONS.map((emoji) => (
                <TouchableOpacity
                  key={emoji}
                  onPress={() => handleReact(selectedMsg, emoji)}
                  style={styles.emojiBtn}
                >
                  <Text style={{ fontSize: 24 }}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              onPress={() => {
                setReplyingTo(selectedMsg);
                setSelectedMsg(null);
              }}
              style={styles.sheetItem}
            >
              <Ionicons name="arrow-undo-outline" size={20} color={colors.icon} />
              <Text style={[styles.sheetText, { color: colors.text }]}>Reply</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setForwardMsg(selectedMsg);
                setSelectedMsg(null);
              }}
              style={styles.sheetItem}
            >
              <Ionicons name="arrow-redo-outline" size={20} color={colors.icon} />
              <Text style={[styles.sheetText, { color: colors.text }]}>Forward</Text>
            </TouchableOpacity>

            {(selectedMsg?.text || selectedMsg?.fileName) && (
              <TouchableOpacity onPress={() => handleCopy(selectedMsg)} style={styles.sheetItem}>
                <Ionicons name="copy-outline" size={20} color={colors.icon} />
                <Text style={[styles.sheetText, { color: colors.text }]}>Copy</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={() => handleToggleStar(selectedMsg)}
              style={styles.sheetItem}
            >
              <Ionicons name="star-outline" size={20} color={colors.icon} />
              <Text style={[styles.sheetText, { color: colors.text }]}>
                {(selectedMsg?.starredBy || []).some(
                  (id) => (id?._id || id)?.toString() === myId
                )
                  ? "Unstar message"
                  : "Star message"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setInfoMsg(selectedMsg);
                setSelectedMsg(null);
              }}
              style={styles.sheetItem}
            >
              <Ionicons name="information-circle-outline" size={20} color={colors.icon} />
              <Text style={[styles.sheetText, { color: colors.text }]}>Info</Text>
            </TouchableOpacity>

            {canEditSelected && (
              <TouchableOpacity
                onPress={() => {
                  setEditingMessage(selectedMsg);
                  setSelectedMsg(null);
                }}
                style={styles.sheetItem}
              >
                <Ionicons name="pencil-outline" size={20} color={colors.icon} />
                <Text style={[styles.sheetText, { color: colors.text }]}>Edit</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={() => handleDelete(selectedMsg, "me")}
              style={styles.sheetItem}
            >
              <Ionicons name="trash-outline" size={20} color={colors.dangerColor} />
              <Text style={[styles.sheetText, { color: colors.dangerColor }]}>
                Delete for me
              </Text>
            </TouchableOpacity>

            {canDeleteEveryoneSelected && (
              <TouchableOpacity
                onPress={() => handleDelete(selectedMsg, "everyone")}
                style={styles.sheetItem}
              >
                <Ionicons name="trash" size={20} color={colors.dangerColor} />
                <Text style={[styles.sheetText, { color: colors.dangerColor }]}>
                  Delete for everyone
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Message Info Modal */}
      <Modal
        transparent
        visible={Boolean(infoMsg)}
        animationType="fade"
        onRequestClose={() => setInfoMsg(null)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setInfoMsg(null)}
          style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}
        >
          <View
            style={[
              styles.infoCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.infoTitle, { color: colors.text }]}>Message info</Text>
            <Text style={[styles.infoMeta, { color: colors.textSecondary }]}>
              Sent: {infoMsg ? formatMessageTime(infoMsg.createdAt) : ""}
            </Text>
            <Text style={[styles.infoMeta, { color: colors.primary, marginTop: 10 }]}>
              Read by ({infoMsg?.readBy?.length || 0})
            </Text>
            {(infoMsg?.readBy || []).map((r, i) => (
              <Text key={i} style={[styles.infoItem, { color: colors.text }]}>
                • {r.userId?.name || "User"} ({formatMessageTime(r.at)})
              </Text>
            ))}
            <Text style={[styles.infoMeta, { color: colors.textSecondary, marginTop: 10 }]}>
              Delivered to ({infoMsg?.deliveredTo?.length || 0})
            </Text>
            {(infoMsg?.deliveredTo || []).map((d, i) => (
              <Text key={i} style={[styles.infoItem, { color: colors.text }]}>
                • {d.userId?.name || "User"} ({formatMessageTime(d.at)})
              </Text>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      <AttachmentPreviewModal
        file={pendingFile}
        onClose={() => setPendingFile(null)}
        onSend={handleSendAttachment}
        sending={uploadingFile}
      />

      <ForwardModal message={forwardMsg} onClose={() => setForwardMsg(null)} />

      <ViewOnceModal message={viewOnceMsg} onClose={() => setViewOnceMsg(null)} />

      <SearchMessagesModal
        visible={searchOpen}
        conversationId={conversationId}
        onClose={() => setSearchOpen(false)}
        onSelect={handleJumpToMessage}
      />

      {/* Fullscreen Image Lightbox */}
      <Modal
        transparent
        visible={Boolean(lightboxUrl)}
        animationType="fade"
        onRequestClose={() => setLightboxUrl(null)}
      >
        <View style={styles.lightboxBackdrop}>
          <SafeAreaView style={styles.lightboxCloseWrap}>
            <TouchableOpacity
              onPress={() => setLightboxUrl(null)}
              style={styles.lightboxCloseBtn}
            >
              <Ionicons name="close" size={26} color="#FFFFFF" />
            </TouchableOpacity>
          </SafeAreaView>
          {lightboxUrl && (
            <Image
              source={{ uri: lightboxUrl }}
              resizeMode="contain"
              style={{ width: "100%", height: "85%" }}
            />
          )}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: {
    height: 58,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  headerProfile: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 2,
  },
  headerInfo: { flex: 1 },
  headerName: { fontSize: 15.5, fontWeight: "600" },
  headerStatus: { fontSize: 11.5, marginTop: 1 },
  headerAction: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  listContent: {
    paddingHorizontal: 10,
    paddingVertical: 12,
    gap: 4,
  },
  loadOlderBtn: {
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: 8,
  },
  loadOlderText: { fontSize: 12, fontWeight: "600" },
  sepWrap: { alignItems: "center", marginVertical: 8 },
  sepPill: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 8 },
  sepText: { fontSize: 11, fontWeight: "600", letterSpacing: 0.4 },
  systemPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    maxWidth: "85%",
  },
  systemText: { fontSize: 12, textAlign: "center" },
  bubbleRow: {
    flexDirection: "row",
    marginVertical: 2,
  },
  bubble: {
    maxWidth: "82%",
    minWidth: 74,
    paddingHorizontal: 11,
    paddingTop: 7,
    paddingBottom: 6,
    borderRadius: 14,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  forwardedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 2,
  },
  forwardedText: { fontSize: 11, fontStyle: "italic" },
  senderName: { fontSize: 12, fontWeight: "600", marginBottom: 2 },
  replyBox: {
    borderLeftWidth: 3,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginBottom: 5,
  },
  replySender: { fontSize: 11.5, fontWeight: "600" },
  replyText: { fontSize: 12 },
  msgText: { fontSize: 15, lineHeight: 20 },
  deletedRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  deletedText: { fontSize: 13.5, fontStyle: "italic" },
  mediaStub: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 2 },
  voBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  mediaImage: { width: 220, height: 220, borderRadius: 10 },
  docCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 10,
    minWidth: 200,
  },
  docMeta: { fontSize: 11.5, marginTop: 2 },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    marginTop: 3,
  },
  metaText: { fontSize: 10.5 },
  reactionsRow: {
    flexDirection: "row",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginTop: 4,
  },
  reactionText: { fontSize: 12 },
  attachMenu: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingVertical: 16,
    paddingHorizontal: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  attachOption: { alignItems: "center", gap: 6, width: 92 },
  attachIconCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center",
  },
  attachLabel: { fontSize: 12, fontWeight: "500", textAlign: "center" },
  composerBanner: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 4,
  },
  bannerLabel: { fontSize: 12, fontWeight: "700" },
  bannerText: { fontSize: 12.5, marginTop: 1 },
  composerWrap: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  inputPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    borderRadius: 24,
    borderWidth: 1,
    paddingLeft: 14,
    paddingRight: 6,
    minHeight: 44,
    maxHeight: 128,
  },
  composerInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 10,
  },
  pillIconBtn: {
    width: 34,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  requestBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 14,
    alignItems: "center",
    gap: 6,
  },
  requestTitle: {
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
  },
  requestDesc: {
    fontSize: 13,
    textAlign: "center",
    lineHeight: 18,
  },
  requestBtns: {
    flexDirection: "row",
    gap: 12,
    width: "100%",
    marginTop: 8,
  },
  reqBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  reqBtnText: {
    fontSize: 14.5,
    fontWeight: "600",
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    padding: 16,
  },
  actionSheet: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
  },
  reactionPicker: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  emojiBtn: { padding: 4 },
  sheetItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  sheetText: { fontSize: 15, fontWeight: "500" },
  infoCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
  },
  infoTitle: { fontSize: 16.5, fontWeight: "700", marginBottom: 6 },
  infoMeta: { fontSize: 13, fontWeight: "600" },
  infoItem: { fontSize: 13.5, marginTop: 3 },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.95)",
    justifyContent: "center",
    alignItems: "center",
  },
  lightboxCloseWrap: { position: "absolute", top: 12, right: 16, zIndex: 10 },
  lightboxCloseBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
});
