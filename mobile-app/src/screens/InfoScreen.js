import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  Modal,
  FlatList,
  Alert,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useAuthStore } from "../store/useAuthStore";
import { useChatStore } from "../store/useChatStore";
import { useColors } from "../store/useUIStore";
import { api } from "../services/api";
import { toast } from "../store/useToastStore";
import { UserAvatar } from "../components/common/UserAvatar";
import { formatLastSeen, getConversationDisplay } from "../lib/formatters";

export function InfoScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const conversationId = route.params?.conversationId;
  const colors = useColors();

  const user = useAuthStore((s) => s.user);
  const myId = user?._id?.toString();
  const updateUserPreferences = useAuthStore((s) => s.updateUserPreferences);

  const conversations = useChatStore((s) => s.conversations);
  const upsertConversation = useChatStore((s) => s.upsertConversation);
  const clearChatMessages = useChatStore((s) => s.clearChatMessages);
  const removeConversation = useChatStore((s) => s.removeConversation);

  const [editing, setEditing] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupDesc, setGroupDesc] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");

  const conversation = useMemo(
    () => conversations.find((c) => c._id === conversationId) || null,
    [conversations, conversationId]
  );
  const display = getConversationDisplay(conversation, myId);

  if (!conversation) return null;

  const isPinned = (user?.pinnedChats || []).map(String).includes(conversationId);
  const isMuted = (user?.mutedChats || []).map(String).includes(conversationId);
  const isArchived = (user?.archivedChats || []).map(String).includes(conversationId);
  const isFavorite = (user?.favoriteChats || []).map(String).includes(conversationId);

  const adminIds = new Set((conversation.admins || []).map((a) => (a?._id || a)?.toString()));
  const isAdmin = conversation.isGroup && adminIds.has(myId);

  const togglePref = async (action, label) => {
    try {
      const { data } = await api.patch(`/users/chat-preferences/${conversationId}`, { action });
      updateUserPreferences(data);
      toast.success(label);
    } catch {
      toast.error("Failed to update chat preference");
    }
  };

  const handlePickGroupIcon = async () => {
    if (!isAdmin) return;
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      toast.error("Photo permission required.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    try {
      const fd = new FormData();
      fd.append("groupIcon", {
        uri: asset.uri,
        name: asset.fileName || `group-${Date.now()}.jpg`,
        type: asset.mimeType || "image/jpeg",
      });
      const { data } = await api.patch(`/conversations/${conversationId}/group`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      upsertConversation(data.conversation);
      toast.success("Group icon updated");
    } catch (err) {
      toast.error(err.userMessage || "Failed to update group icon");
    }
  };

  const handleSaveGroup = async () => {
    if (!groupName.trim()) return;
    try {
      const { data } = await api.patch(`/conversations/${conversationId}/group`, {
        groupName: groupName.trim(),
        groupDescription: groupDesc.trim(),
      });
      upsertConversation(data.conversation);
      setEditing(false);
      toast.success("Group updated");
    } catch (err) {
      toast.error(err.userMessage || "Failed to update group");
    }
  };

  const openAddMembers = async () => {
    setAddOpen(true);
    try {
      const { data } = await api.get("/users/search", { params: { q: "" } });
      const existing = new Set((conversation.participants || []).map((p) => (p._id || p).toString()));
      setSearchResults((data.users || []).filter((u) => !existing.has(u._id)));
    } catch {
      setSearchResults([]);
    }
  };

  const handleAddMember = async (memberId) => {
    try {
      const { data } = await api.post(`/conversations/${conversationId}/members`, {
        memberIds: [memberId],
      });
      upsertConversation(data.conversation);
      setSearchResults((prev) => prev.filter((u) => u._id !== memberId));
      toast.success("Member added");
    } catch (err) {
      toast.error(err.userMessage || "Failed to add member");
    }
  };

  const handleToggleAdmin = async (memberId, action) => {
    try {
      const { data } = await api.patch(`/conversations/${conversationId}/admins`, {
        memberId,
        action,
      });
      upsertConversation(data.conversation);
      toast.success(action === "promote" ? "Promoted to admin" : "Admin removed");
    } catch (err) {
      toast.error(err.userMessage || "Action failed");
    }
  };

  const handleRemoveMember = (member) => {
    Alert.alert("Remove member", `Remove ${member.name} from this group?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          try {
            const { data } = await api.delete(
              `/conversations/${conversationId}/members/${member._id}`
            );
            upsertConversation(data.conversation);
            toast.success("Member removed");
          } catch (err) {
            toast.error(err.userMessage || "Failed to remove member");
          }
        },
      },
    ]);
  };

  const handleClearChat = () => {
    Alert.alert("Clear chat", "Remove all messages from this chat?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: async () => {
          try {
            await api.post(`/conversations/${conversationId}/clear`);
            clearChatMessages(conversationId);
            toast.success("Chat cleared");
          } catch {
            toast.error("Failed to clear chat");
          }
        },
      },
    ]);
  };

  const handleLeaveOrDelete = () => {
    const isGroup = conversation.isGroup;
    Alert.alert(
      isGroup ? "Exit group" : "Delete chat",
      isGroup
        ? "You will no longer receive messages from this group."
        : "Remove this chat from your list?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: isGroup ? "Exit" : "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              if (isGroup) {
                await api.post(`/conversations/${conversationId}/exit`);
              } else {
                await api.delete(`/conversations/${conversationId}`);
              }
              removeConversation(conversationId);
              navigation.navigate("MainTabs", { screen: "Chats" });
            } catch (err) {
              toast.error(err.userMessage || "Operation failed");
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView edges={["top", "bottom"]} style={[styles.container, { backgroundColor: colors.panel }]}>
      <View
        style={[
          styles.header,
          { backgroundColor: colors.header, borderBottomColor: colors.border },
        ]}
      >
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={23} color={colors.icon} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>
          {conversation.isGroup ? "Group info" : "Contact info"}
        </Text>
      </View>

      <ScrollView>
        <View style={[styles.hero, { borderBottomColor: colors.search }]}>
          <View>
            <UserAvatar
              src={display.avatar}
              name={display.name}
              isGroup={conversation.isGroup}
              size="2xl"
            />
            {isAdmin && (
              <TouchableOpacity
                onPress={handlePickGroupIcon}
                style={[
                  styles.camBadge,
                  { backgroundColor: colors.primary, borderColor: colors.panel },
                ]}
              >
                <Ionicons name="camera" size={17} color="#FFFFFF" />
              </TouchableOpacity>
            )}
          </View>

          {editing && isAdmin ? (
            <View style={{ width: "100%", marginTop: 14, gap: 10 }}>
              <TextInput
                value={groupName}
                onChangeText={setGroupName}
                placeholder="Group name"
                placeholderTextColor={colors.textSecondary}
                style={[styles.editInput, { backgroundColor: colors.search, color: colors.text }]}
              />
              <TextInput
                value={groupDesc}
                onChangeText={setGroupDesc}
                placeholder="Group description"
                placeholderTextColor={colors.textSecondary}
                multiline
                style={[
                  styles.editInput,
                  { backgroundColor: colors.search, color: colors.text, minHeight: 60 },
                ]}
              />
              <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 10 }}>
                <TouchableOpacity onPress={() => setEditing(false)} style={styles.cancelBtn}>
                  <Text style={{ color: colors.textSecondary, fontWeight: "600" }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleSaveGroup}
                  style={[styles.saveBtn, { backgroundColor: colors.primary }]}
                >
                  <Text style={{ color: "#FFFFFF", fontWeight: "600" }}>Save</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <>
              <View style={styles.nameRow}>
                <Text style={[styles.name, { color: colors.text }]}>{display.name}</Text>
                {isAdmin && (
                  <TouchableOpacity
                    onPress={() => {
                      setGroupName(conversation.groupName || "");
                      setGroupDesc(conversation.groupDescription || "");
                      setEditing(true);
                    }}
                  >
                    <Ionicons name="pencil-outline" size={18} color={colors.icon} />
                  </TouchableOpacity>
                )}
              </View>
              <Text style={[styles.sub, { color: colors.textSecondary }]}>
                {conversation.isGroup
                  ? `Group • ${conversation.participants?.length || 0} members`
                  : display.isOnline
                  ? "Online"
                  : formatLastSeen(display.lastSeen) || display.otherUser?.email || ""}
              </Text>
              {(conversation.groupDescription || display.otherUser?.about) && (
                <Text style={[styles.about, { color: colors.text }]}>
                  {conversation.isGroup
                    ? conversation.groupDescription
                    : display.otherUser?.about}
                </Text>
              )}
            </>
          )}
        </View>

        <View style={[styles.section, { borderBottomColor: colors.search }]}>
          <TouchableOpacity
            onPress={() => togglePref(isPinned ? "unpin" : "pin", isPinned ? "Unpinned" : "Pinned")}
            style={styles.actionRow}
          >
            <Ionicons name="pin-outline" size={20} color={colors.icon} />
            <Text style={[styles.actionText, { color: colors.text }]}>
              {isPinned ? "Unpin chat" : "Pin chat"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => togglePref(isMuted ? "unmute" : "mute", isMuted ? "Unmuted" : "Muted")}
            style={styles.actionRow}
          >
            <Ionicons
              name={isMuted ? "volume-high-outline" : "volume-mute-outline"}
              size={20}
              color={colors.icon}
            />
            <Text style={[styles.actionText, { color: colors.text }]}>
              {isMuted ? "Unmute notifications" : "Mute notifications"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() =>
              togglePref(
                isFavorite ? "unfavorite" : "favorite",
                isFavorite ? "Removed from favorites" : "Added to favorites"
              )
            }
            style={styles.actionRow}
          >
            <Ionicons
              name={isFavorite ? "heart" : "heart-outline"}
              size={20}
              color={isFavorite ? colors.primary : colors.icon}
            />
            <Text style={[styles.actionText, { color: colors.text }]}>
              {isFavorite ? "Remove from favorites" : "Add to favorites"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() =>
              togglePref(
                isArchived ? "unarchive" : "archive",
                isArchived ? "Unarchived" : "Archived"
              )
            }
            style={styles.actionRow}
          >
            <Ionicons name="archive-outline" size={20} color={colors.icon} />
            <Text style={[styles.actionText, { color: colors.text }]}>
              {isArchived ? "Unarchive chat" : "Archive chat"}
            </Text>
          </TouchableOpacity>
        </View>

        {conversation.isGroup && (
          <View style={[styles.section, { borderBottomColor: colors.search }]}>
            <Text style={[styles.sectionLabel, { color: colors.primary }]}>
              {conversation.participants?.length || 0} Members
            </Text>

            {isAdmin && (
              <TouchableOpacity onPress={openAddMembers} style={styles.memberRow}>
                <View style={[styles.addCircle, { backgroundColor: colors.primary }]}>
                  <Ionicons name="person-add" size={18} color="#FFFFFF" />
                </View>
                <Text style={[styles.memberName, { color: colors.text }]}>Add member</Text>
              </TouchableOpacity>
            )}

            {(conversation.participants || []).map((p) => {
              const pid = (p?._id || p)?.toString();
              const isMemberAdmin = adminIds.has(pid);
              const isSelf = pid === myId;
              return (
                <View key={pid} style={styles.memberRow}>
                  <UserAvatar src={p.avatar} name={p.name} size="sm" />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text style={[styles.memberName, { color: colors.text }]} numberOfLines={1}>
                        {isSelf ? `${p.name} (You)` : p.name}
                      </Text>
                      {isMemberAdmin && (
                        <View style={[styles.adminBadge, { backgroundColor: colors.chipActiveBg }]}>
                          <Text style={[styles.adminText, { color: colors.chipActiveText }]}>
                            Admin
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text style={[styles.memberSub, { color: colors.textSecondary }]} numberOfLines={1}>
                      {p.about || p.email}
                    </Text>
                  </View>
                  {isAdmin && !isSelf && (
                    <View style={{ flexDirection: "row", gap: 4 }}>
                      <TouchableOpacity
                        onPress={() =>
                          handleToggleAdmin(pid, isMemberAdmin ? "demote" : "promote")
                        }
                        style={styles.memberActionBtn}
                      >
                        <Ionicons
                          name="shield-checkmark-outline"
                          size={18}
                          color={isMemberAdmin ? colors.primary : colors.icon}
                        />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleRemoveMember(p)}
                        style={styles.memberActionBtn}
                      >
                        <Ionicons name="trash-outline" size={18} color={colors.dangerColor} />
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}

        <View style={styles.section}>
          <TouchableOpacity onPress={handleClearChat} style={styles.actionRow}>
            <Ionicons name="trash-outline" size={20} color={colors.dangerColor} />
            <Text style={[styles.actionText, { color: colors.dangerColor }]}>Clear chat</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={handleLeaveOrDelete} style={styles.actionRow}>
            <Ionicons
              name={conversation.isGroup ? "exit-outline" : "close-circle-outline"}
              size={20}
              color={colors.dangerColor}
            />
            <Text style={[styles.actionText, { color: colors.dangerColor }]}>
              {conversation.isGroup ? "Exit group" : "Delete chat"}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <Modal visible={addOpen} animationType="slide" transparent onRequestClose={() => setAddOpen(false)}>
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setAddOpen(false)}
          style={styles.modalBackdrop}
        >
          <View style={[styles.sheet, { backgroundColor: colors.card }]}>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>Add member</Text>
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Filter users..."
              placeholderTextColor={colors.textSecondary}
              style={[styles.editInput, { backgroundColor: colors.search, color: colors.text, marginBottom: 10 }]}
            />
            <FlatList
              data={searchResults.filter((u) =>
                u.name.toLowerCase().includes(searchQuery.toLowerCase())
              )}
              keyExtractor={(item) => item._id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  onPress={() => handleAddMember(item._id)}
                  style={styles.memberRow}
                >
                  <UserAvatar src={item.avatar} name={item.name} size="sm" />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.memberName, { color: colors.text }]}>{item.name}</Text>
                    <Text style={[styles.memberSub, { color: colors.textSecondary }]}>{item.email}</Text>
                  </View>
                  <Ionicons name="person-add-outline" size={18} color={colors.primary} />
                </TouchableOpacity>
              )}
            />
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 18, fontWeight: "600" },
  hero: {
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 26,
    borderBottomWidth: 8,
  },
  camBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14 },
  name: { fontSize: 21, fontWeight: "700", textAlign: "center" },
  sub: { fontSize: 13, marginTop: 4, textAlign: "center" },
  about: { fontSize: 14, marginTop: 10, textAlign: "center" },
  editInput: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14.5 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 8 },
  saveBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999 },
  section: { paddingHorizontal: 18, paddingVertical: 10, borderBottomWidth: 8 },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    paddingVertical: 8,
  },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 13 },
  actionText: { fontSize: 15.5, fontWeight: "500" },
  memberRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9 },
  addCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  memberName: { fontSize: 15, fontWeight: "500" },
  memberSub: { fontSize: 12, marginTop: 1 },
  memberActionBtn: { padding: 6 },
  adminBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  adminText: { fontSize: 10.5, fontWeight: "700" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "60%",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
  },
  sheetTitle: { fontSize: 16.5, fontWeight: "700", marginBottom: 10 },
});
