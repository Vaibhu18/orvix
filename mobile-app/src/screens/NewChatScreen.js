import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { api } from "../services/api";
import { useChatStore } from "../store/useChatStore";
import { useColors } from "../store/useUIStore";
import { toast } from "../store/useToastStore";
import { UserAvatar } from "../components/common/UserAvatar";

export function NewChatScreen() {
  const navigation = useNavigation();
  const colors = useColors();
  const startDirectChat = useChatStore((s) => s.startDirectChat);

  const [query, setQuery] = useState("");
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creatingId, setCreatingId] = useState(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const { data } = await api.get("/users/search", { params: { q: query.trim() } });
        if (active) setUsers(data.users || []);
      } catch (err) {
        if (active) toast.error(err.userMessage || "Failed to load users");
      } finally {
        if (active) setLoading(false);
      }
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const handleSelectUser = async (user) => {
    setCreatingId(user._id);
    try {
      const conv = await startDirectChat(user._id);
      navigation.replace("ChatRoom", { conversationId: conv._id });
    } catch (err) {
      toast.error(err.userMessage || "Could not start chat");
      setCreatingId(null);
    }
  };

  return (
    <SafeAreaView edges={["top", "bottom"]} style={[styles.container, { backgroundColor: colors.panel }]}>
      <View style={[styles.header, { backgroundColor: colors.header, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={23} color={colors.icon} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>New chat</Text>
      </View>

      <View style={styles.searchWrap}>
        <View style={[styles.searchBox, { backgroundColor: colors.search }]}>
          <Ionicons name="search" size={17} color={colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search by name or email..."
            placeholderTextColor={colors.textSecondary}
            autoFocus
            style={[styles.searchInput, { color: colors.text }]}
          />
        </View>
      </View>

      <TouchableOpacity
        onPress={() => navigation.replace("NewGroup")}
        style={[styles.newGroupRow, { borderBottomColor: colors.border }]}
      >
        <View style={[styles.groupIcon, { backgroundColor: colors.primary }]}>
          <Ionicons name="people" size={20} color="#FFFFFF" />
        </View>
        <Text style={[styles.newGroupText, { color: colors.text }]}>New group</Text>
      </TouchableOpacity>

      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={users}
          keyExtractor={(item) => item._id}
          renderItem={({ item }) => (
            <TouchableOpacity
              disabled={creatingId === item._id}
              onPress={() => handleSelectUser(item)}
              style={styles.userRow}
            >
              <UserAvatar
                src={item.avatar}
                name={item.name}
                size="md"
                showOnline
                isOnline={item.isOnline}
              />
              <View style={[styles.userBody, { borderBottomColor: colors.border }]}>
                <Text style={[styles.userName, { color: colors.text }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[styles.userSub, { color: colors.textSecondary }]} numberOfLines={1}>
                  {item.about || item.email}
                </Text>
              </View>
              {creatingId === item._id && (
                <ActivityIndicator size="small" color={colors.primary} style={{ marginRight: 16 }} />
              )}
            </TouchableOpacity>
          )}
          ListEmptyComponent={
            <Text style={[styles.empty, { color: colors.textSecondary }]}>
              No users found.
            </Text>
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
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 18,
    fontWeight: "600",
  },
  searchWrap: {
    padding: 12,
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
  newGroupRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  groupIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  newGroupText: {
    fontSize: 15.5,
    fontWeight: "600",
  },
  userRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 16,
    gap: 12,
  },
  userBody: {
    flex: 1,
    paddingVertical: 12,
    paddingRight: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  userName: {
    fontSize: 15.5,
    fontWeight: "500",
  },
  userSub: {
    fontSize: 12.5,
    marginTop: 2,
  },
  empty: {
    textAlign: "center",
    marginTop: 40,
    fontSize: 13.5,
  },
});
