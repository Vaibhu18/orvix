import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { api } from "../services/api";
import { useColors } from "../store/useUIStore";
import { formatChatListTime } from "../lib/formatters";
import { toast } from "../store/useToastStore";

export function StarredMessagesScreen() {
  const navigation = useNavigation();
  const colors = useColors();
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get("/messages/starred/all");
        setMessages(data.messages || []);
      } catch {
        toast.error("Failed to load starred messages");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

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
        <Text style={[styles.headerTitle, { color: colors.text }]}>Starred messages</Text>
      </View>

      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={messages}
          keyExtractor={(item) => item._id}
          renderItem={({ item }) => {
            const convId = item.conversationId?._id || item.conversationId;
            return (
              <TouchableOpacity
                onPress={() => convId && navigation.navigate("ChatRoom", { conversationId: convId })}
                style={[styles.card, { borderBottomColor: colors.border }]}
              >
                <View style={styles.topRow}>
                  <Text style={[styles.sender, { color: colors.primary }]} numberOfLines={1}>
                    {item.senderId?.name || "Unknown"}
                  </Text>
                  <Text style={[styles.time, { color: colors.textSecondary }]}>
                    {formatChatListTime(item.createdAt)}
                  </Text>
                </View>
                <Text style={[styles.body, { color: colors.text }]} numberOfLines={3}>
                  {item.text || `[${item.type}]`}
                </Text>
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="star-outline" size={44} color={colors.textSecondary + "66"} />
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                Long-press any message in a chat to star it.
              </Text>
            </View>
          }
        />
      )}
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
  card: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 4,
    gap: 8,
  },
  sender: { fontSize: 13.5, fontWeight: "600", flex: 1 },
  time: { fontSize: 11.5 },
  body: { fontSize: 14.5, lineHeight: 20 },
  emptyBox: {
    alignItems: "center",
    paddingVertical: 64,
    paddingHorizontal: 32,
    gap: 12,
  },
  emptyText: { fontSize: 13.5, textAlign: "center" },
});
