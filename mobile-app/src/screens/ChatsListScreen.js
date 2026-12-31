import React, { useMemo } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useAuthStore } from "../store/useAuthStore";
import { useChatStore } from "../store/useChatStore";
import { useColors } from "../store/useUIStore";
import { UserAvatar } from "../components/common/UserAvatar";
import { MessageTicks } from "../components/common/MessageTicks";
import { OrvixLogo } from "../components/common/OrvixLogo";
import {
  formatChatListTime,
  getConversationDisplay,
  getLastMessagePreview,
} from "../lib/formatters";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "requests", label: "Requests" },
  { key: "unread", label: "Unread" },
  { key: "groups", label: "Groups" },
  { key: "favorites", label: "Favorites" },
  { key: "archived", label: "Archived" },
];

export function ChatsListScreen() {
  const navigation = useNavigation();
  const colors = useColors();
  const user = useAuthStore((s) => s.user);
  const myId = user?._id?.toString();

  const conversations = useChatStore((s) => s.conversations);
  const loadingConversations = useChatStore((s) => s.loadingConversations);
  const fetchConversations = useChatStore((s) => s.fetchConversations);
  const typingByConv = useChatStore((s) => s.typingByConv);
  const searchQuery = useChatStore((s) => s.searchQuery);
  const setSearchQuery = useChatStore((s) => s.setSearchQuery);
  const activeFilter = useChatStore((s) => s.activeFilter);
  const setActiveFilter = useChatStore((s) => s.setActiveFilter);

  const pinnedSet = useMemo(() => new Set((user?.pinnedChats || []).map(String)), [user?.pinnedChats]);
  const archivedSet = useMemo(
    () => new Set((user?.archivedChats || []).map(String)),
    [user?.archivedChats]
  );
  const mutedSet = useMemo(() => new Set((user?.mutedChats || []).map(String)), [user?.mutedChats]);
  const favoriteSet = useMemo(
    () => new Set((user?.favoriteChats || []).map(String)),
    [user?.favoriteChats]
  );
  const markedUnreadSet = useMemo(
    () => new Set((user?.markedUnreadChats || []).map(String)),
    [user?.markedUnreadChats]
  );

  const pendingRequestsCount = useMemo(
    () =>
      conversations.filter((conv) => {
        if (conv.isGroup) return false;
        const reqStatus = conv.requestStatus || "accepted";
        const requesterId = (conv.requestedBy?._id || conv.requestedBy || "").toString();
        return reqStatus === "pending" && requesterId !== myId;
      }).length,
    [conversations, myId]
  );

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations
      .filter((conv) => {
        const cid = conv._id?.toString();
        const isArchived = archivedSet.has(cid);
        const isUnread = (conv.unreadCount || 0) > 0 || markedUnreadSet.has(cid);
        const reqStatus = conv.isGroup ? "accepted" : conv.requestStatus || "accepted";
        const requesterId = (conv.requestedBy?._id || conv.requestedBy || "").toString();
        const isIncomingRequest = reqStatus === "pending" && requesterId !== myId;

        if (activeFilter === "requests") {
          return isIncomingRequest;
        }
        if (activeFilter === "archived") {
          if (!isArchived) return false;
        } else if (isArchived) {
          return false;
        }

        if (activeFilter === "unread" && !isUnread) return false;
        if (activeFilter === "groups" && !conv.isGroup) return false;
        if (activeFilter === "favorites" && !favoriteSet.has(cid)) return false;

        if (q) {
          const display = getConversationDisplay(conv, myId);
          const preview = getLastMessagePreview(conv.lastMessage);
          return (
            display.name.toLowerCase().includes(q) ||
            preview.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        const aPinned = pinnedSet.has(a._id?.toString()) ? 1 : 0;
        const bPinned = pinnedSet.has(b._id?.toString()) ? 1 : 0;
        if (aPinned !== bPinned) return bPinned - aPinned;
        return new Date(b.lastMessageAt || 0) - new Date(a.lastMessageAt || 0);
      });
  }, [conversations, searchQuery, activeFilter, myId, pinnedSet, archivedSet, favoriteSet, markedUnreadSet]);

  const renderItem = ({ item }) => {
    const display = getConversationDisplay(item, myId);
    const lastMsg = item.lastMessage;
    const cid = item._id?.toString();
    const isPinned = pinnedSet.has(cid);
    const isMuted = mutedSet.has(cid);
    const unreadCount = item.unreadCount || 0;
    const showUnread = unreadCount > 0 || markedUnreadSet.has(cid);
    const isLastMine =
      lastMsg && (lastMsg.senderId?._id || lastMsg.senderId)?.toString() === myId;
    const typingList = typingByConv[cid] || [];
    const isTyping = typingList.length > 0;
    const reqStatus = item.isGroup ? "accepted" : item.requestStatus || "accepted";
    const requesterId = (item.requestedBy?._id || item.requestedBy || "").toString();
    const isIncomingRequest = reqStatus === "pending" && requesterId !== myId;
    const isOutgoingRequest = reqStatus === "pending" && requesterId === myId;
    const isDeclinedRequest = reqStatus === "declined";

    return (
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={() => navigation.navigate("ChatRoom", { conversationId: item._id })}
        style={[styles.row, { backgroundColor: colors.panel }]}
      >
        <UserAvatar
          src={display.avatar}
          name={display.name}
          isGroup={item.isGroup}
          size="lg"
          showOnline={!item.isGroup}
          isOnline={display.isOnline}
        />

        <View style={[styles.rowBody, { borderBottomColor: colors.border }]}>
          <View style={styles.rowTop}>
            <Text
              numberOfLines={1}
              style={[
                styles.rowName,
                { color: colors.text, fontWeight: showUnread ? "700" : "500" },
              ]}
            >
              {display.name}
            </Text>
            <Text
              style={[
                styles.rowTime,
                { color: showUnread ? colors.primary : colors.textSecondary },
              ]}
            >
              {formatChatListTime(lastMsg?.createdAt || item.lastMessageAt)}
            </Text>
          </View>

          <View style={styles.rowBottom}>
            <View style={styles.previewRow}>
              {isTyping ? (
                <Text
                  numberOfLines={1}
                  style={[styles.previewText, { color: colors.primary, fontWeight: "500" }]}
                >
                  {item.isGroup
                    ? `${typingList[0]?.userName || "Someone"} is typing...`
                    : "typing..."}
                </Text>
              ) : isIncomingRequest ? (
                <Text
                  numberOfLines={1}
                  style={[styles.previewText, { color: colors.primary, fontWeight: "600" }]}
                >
                  Sent you a message request
                </Text>
              ) : isOutgoingRequest ? (
                <Text
                  numberOfLines={1}
                  style={[styles.previewText, { color: colors.textSecondary, fontStyle: "italic" }]}
                >
                  Message request sent
                </Text>
              ) : isDeclinedRequest ? (
                <Text
                  numberOfLines={1}
                  style={[styles.previewText, { color: colors.dangerColor, fontStyle: "italic" }]}
                >
                  Request declined
                </Text>
              ) : (
                <>
                  {isLastMine && lastMsg?.type !== "system" && !lastMsg?.isDeletedForEveryone && (
                    <View style={{ marginRight: 4 }}>
                      <MessageTicks message={lastMsg} size={15} />
                    </View>
                  )}
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.previewText,
                      {
                        color: showUnread ? colors.text : colors.textSecondary,
                        fontStyle: lastMsg?.isDeletedForEveryone ? "italic" : "normal",
                      },
                    ]}
                  >
                    {lastMsg ? getLastMessagePreview(lastMsg) : "No messages yet"}
                  </Text>
                </>
              )}
            </View>

            <View style={styles.badges}>
              {isIncomingRequest && (
                <View style={[styles.reqBadge, { backgroundColor: colors.primary + "22" }]}>
                  <Text style={[styles.reqBadgeText, { color: colors.primary }]}>Request</Text>
                </View>
              )}
              {isMuted && (
                <Ionicons name="volume-mute" size={14} color={colors.textSecondary} />
              )}
              {isPinned && (
                <Ionicons name="pin" size={14} color={colors.textSecondary} />
              )}
              {showUnread && (
                <View style={[styles.unreadBadge, { backgroundColor: colors.unread }]}>
                  <Text style={styles.unreadText}>
                    {unreadCount > 99 ? "99+" : unreadCount || ""}
                  </Text>
                </View>
              )}
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView edges={["top"]} style={[styles.container, { backgroundColor: colors.panel }]}>
      <View style={[styles.header, { backgroundColor: colors.header }]}>
        <OrvixLogo variant="full" size={28} textSize={22} textColor={colors.text} />
        <View style={styles.headerActions}>
          <TouchableOpacity
            onPress={() => navigation.navigate("StarredMessages")}
            style={styles.iconBtn}
          >
            <Ionicons name="star-outline" size={21} color={colors.icon} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => navigation.navigate("NewGroup")}
            style={styles.iconBtn}
          >
            <Ionicons name="people-outline" size={22} color={colors.icon} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <View style={[styles.searchBox, { backgroundColor: colors.search }]}>
          <Ionicons name="search" size={17} color={colors.textSecondary} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search chats..."
            placeholderTextColor={colors.textSecondary}
            style={[styles.searchInput, { color: colors.text }]}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery("")}>
              <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipsScroll}
        contentContainerStyle={styles.chipsRow}
      >
        {FILTERS.map((f) => {
          const active = activeFilter === f.key;
          return (
            <TouchableOpacity
              key={f.key}
              onPress={() => setActiveFilter(f.key)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.chipActiveBg : colors.chipBg,
                  borderColor: active ? colors.primary + "44" : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: active ? colors.chipActiveText : colors.textSecondary },
                ]}
              >
                {f.key === "requests" && pendingRequestsCount > 0
                  ? `${f.label} (${pendingRequestsCount})`
                  : f.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <FlatList
        data={filteredConversations}
        keyExtractor={(item) => item._id}
        renderItem={renderItem}
        refreshControl={
          <RefreshControl
            refreshing={loadingConversations}
            onRefresh={fetchConversations}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        contentContainerStyle={filteredConversations.length === 0 ? styles.emptyContainer : { paddingBottom: 88 }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="chatbubbles-outline" size={48} color={colors.textSecondary + "66"} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {activeFilter === "archived"
                ? "No archived chats"
                : searchQuery
                ? "No matching chats"
                : "No conversations yet"}
            </Text>
            <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
              Tap the button below to start messaging someone on Orvix.
            </Text>
          </View>
        }
      />

      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => navigation.navigate("NewChat")}
        style={[styles.fab, { backgroundColor: colors.primary }]}
      >
        <Ionicons name="chatbubble-ellipses" size={24} color="#FFFFFF" />
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    height: 58,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  searchWrap: {
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 8,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 999,
    paddingHorizontal: 14,
    height: 40,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    paddingVertical: 0,
  },
  chipsScroll: {
    flexGrow: 0,
    maxHeight: 42,
  },
  chipsRow: {
    paddingHorizontal: 14,
    paddingBottom: 8,
    gap: 8,
    alignItems: "center",
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 14,
    gap: 12,
  },
  rowBody: {
    flex: 1,
    paddingVertical: 13,
    paddingRight: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  rowName: {
    flex: 1,
    fontSize: 15.5,
  },
  rowTime: {
    fontSize: 11.5,
  },
  rowBottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
    gap: 8,
  },
  previewRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  previewText: {
    flex: 1,
    fontSize: 13.5,
  },
  badges: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  unreadText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  reqBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  reqBadgeText: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  emptyContainer: {
    flexGrow: 1,
  },
  emptyBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 36,
    paddingBottom: 60,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "600",
    marginTop: 12,
  },
  emptySub: {
    fontSize: 13,
    textAlign: "center",
    marginTop: 6,
    lineHeight: 18,
  },
  fab: {
    position: "absolute",
    right: 18,
    bottom: 18,
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
