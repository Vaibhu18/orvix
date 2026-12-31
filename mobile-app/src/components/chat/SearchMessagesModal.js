import React, { useEffect, useState } from "react";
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
import { api } from "../../services/api";
import { useColors } from "../../store/useUIStore";
import { formatChatListTime } from "../../lib/formatters";

export function SearchMessagesModal({ visible, conversationId, onClose, onSelect }) {
  const colors = useColors();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) {
      setQuery("");
      setResults([]);
      return;
    }
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const { data } = await api.get(`/messages/${conversationId}/search`, {
          params: { q: query.trim() },
        });
        setResults(data.messages || []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [visible, query, conversationId]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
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
            <Ionicons name="arrow-back" size={23} color={colors.icon} />
          </TouchableOpacity>
          <View style={[styles.searchBox, { backgroundColor: colors.search }]}>
            <Ionicons name="search" size={16} color={colors.textSecondary} />
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder="Search in chat..."
              placeholderTextColor={colors.textSecondary}
              style={[styles.input, { color: colors.text }]}
            />
            {query ? (
              <TouchableOpacity onPress={() => setQuery("")}>
                <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 28 }} />
        ) : (
          <FlatList
            data={results}
            keyExtractor={(item) => item._id}
            renderItem={({ item }) => (
              <TouchableOpacity
                onPress={() => {
                  onSelect?.(item);
                  onClose();
                }}
                style={[styles.row, { borderBottomColor: colors.border }]}
              >
                <View style={styles.topRow}>
                  <Text style={[styles.sender, { color: colors.primary }]} numberOfLines={1}>
                    {item.senderId?.name || "Member"}
                  </Text>
                  <Text style={[styles.time, { color: colors.textSecondary }]}>
                    {formatChatListTime(item.createdAt)}
                  </Text>
                </View>
                <Text style={[styles.text, { color: colors.text }]} numberOfLines={2}>
                  {item.text || item.fileName || `[${item.type}]`}
                </Text>
              </TouchableOpacity>
            )}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: colors.textSecondary }]}>
                {query.trim()
                  ? "No matching messages."
                  : "Search for text or file names in this chat."}
              </Text>
            }
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    height: 58,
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
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 999,
    paddingHorizontal: 12,
    height: 38,
  },
  input: { flex: 1, fontSize: 14.5 },
  row: {
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 3,
  },
  sender: { fontSize: 13.5, fontWeight: "600", flex: 1 },
  time: { fontSize: 11.5 },
  text: { fontSize: 14.5 },
  empty: { textAlign: "center", marginTop: 48, fontSize: 13.5, paddingHorizontal: 24 },
});
