import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuthStore } from "../../store/useAuthStore";
import { useChatStore } from "../../store/useChatStore";
import { useColors } from "../../store/useUIStore";
import { api } from "../../services/api";
import { toast } from "../../store/useToastStore";
import { getConversationDisplay } from "../../lib/formatters";
import { UserAvatar } from "../common/UserAvatar";

export function ForwardModal({ message, onClose }) {
  const colors = useColors();
  const myId = useAuthStore((s) => s.user?._id?.toString());
  const conversations = useChatStore((s) => s.conversations);

  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [sending, setSending] = useState(false);

  if (!message) return null;

  const filtered = conversations.filter((c) => {
    const d = getConversationDisplay(c, myId);
    return d.name.toLowerCase().includes(query.trim().toLowerCase());
  });

  const toggle = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleForward = async () => {
    if (selectedIds.length === 0 || sending) return;
    setSending(true);
    try {
      await api.post(`/messages/${message._id}/forward`, {
        conversationIds: selectedIds,
      });
      toast.success(
        `Forwarded to ${selectedIds.length} chat${selectedIds.length > 1 ? "s" : ""}`
      );
      setSelectedIds([]);
      setQuery("");
      onClose();
    } catch (err) {
      toast.error(err.userMessage || "Failed to forward message");
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={Boolean(message)} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView
        edges={["top", "bottom"]}
        style={[styles.container, { backgroundColor: colors.panel }]}
      >
        <View
          style={[
            styles.header,
            { backgroundColor: colors.header, borderBottomColor: colors.border },
          ]}
        >
          <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
            <Ionicons name="close" size={24} color={colors.icon} />
          </TouchableOpacity>
          <Text style={[styles.title, { color: colors.text }]}>Forward to...</Text>
        </View>

        <View style={styles.searchWrap}>
          <View style={[styles.searchBox, { backgroundColor: colors.search }]}>
            <Ionicons name="search" size={17} color={colors.textSecondary} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search chats..."
              placeholderTextColor={colors.textSecondary}
              style={[styles.searchInput, { color: colors.text }]}
            />
          </View>
        </View>

        <FlatList
          data={filtered}
          keyExtractor={(item) => item._id}
          renderItem={({ item }) => {
            const d = getConversationDisplay(item, myId);
            const checked = selectedIds.includes(item._id);
            return (
              <TouchableOpacity onPress={() => toggle(item._id)} style={styles.row}>
                <UserAvatar src={d.avatar} name={d.name} isGroup={item.isGroup} size="md" />
                <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                  {d.name}
                </Text>
                <Ionicons
                  name={checked ? "checkmark-circle" : "ellipse-outline"}
                  size={23}
                  color={checked ? colors.primary : colors.textSecondary}
                />
              </TouchableOpacity>
            );
          }}
        />

        <View
          style={[
            styles.footer,
            { backgroundColor: colors.header, borderTopColor: colors.border },
          ]}
        >
          <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
            {selectedIds.length} selected
          </Text>
          <TouchableOpacity
            disabled={selectedIds.length === 0 || sending}
            onPress={handleForward}
            style={[
              styles.sendBtn,
              {
                backgroundColor: colors.primary,
                opacity: selectedIds.length === 0 || sending ? 0.45 : 1,
              },
            ]}
          >
            {sending ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="send" size={14} color="#FFFFFF" />
                <Text style={styles.sendText}>Forward</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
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
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 18, fontWeight: "600" },
  searchWrap: { padding: 12 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 999,
    paddingHorizontal: 14,
    height: 40,
  },
  searchInput: { flex: 1, fontSize: 14.5 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  name: { flex: 1, fontSize: 15.5, fontWeight: "500" },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sendBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 999,
  },
  sendText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
});
