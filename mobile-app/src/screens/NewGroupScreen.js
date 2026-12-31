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

export function NewGroupScreen() {
  const navigation = useNavigation();
  const colors = useColors();
  const createGroup = useChatStore((s) => s.createGroup);

  const [groupName, setGroupName] = useState("");
  const [groupDescription, setGroupDescription] = useState("");
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const { data } = await api.get("/users/search", { params: { q: query.trim() } });
        if (active) setUsers(data.users || []);
      } catch {
        // non-fatal
      } finally {
        if (active) setLoading(false);
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const toggleUser = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCreate = async () => {
    if (!groupName.trim()) {
      toast.error("Please enter a group name");
      return;
    }
    if (selectedIds.length === 0) {
      toast.error("Select at least one participant");
      return;
    }
    setCreating(true);
    try {
      const conv = await createGroup({
        groupName: groupName.trim(),
        groupDescription: groupDescription.trim(),
        participantIds: selectedIds,
      });
      toast.success("Group created!");
      navigation.replace("ChatRoom", { conversationId: conv._id });
    } catch (err) {
      toast.error(err.userMessage || "Failed to create group");
      setCreating(false);
    }
  };

  return (
    <SafeAreaView edges={["top", "bottom"]} style={[styles.container, { backgroundColor: colors.panel }]}>
      <View style={[styles.header, { backgroundColor: colors.header, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={23} color={colors.icon} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.text }]}>New group</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {selectedIds.length} selected
          </Text>
        </View>
        <TouchableOpacity
          disabled={creating || !groupName.trim() || selectedIds.length === 0}
          onPress={handleCreate}
          style={[
            styles.createBtn,
            {
              backgroundColor: colors.primary,
              opacity: creating || !groupName.trim() || selectedIds.length === 0 ? 0.5 : 1,
            },
          ]}
        >
          {creating ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.createBtnText}>Create</Text>
          )}
        </TouchableOpacity>
      </View>

      <View style={[styles.form, { borderBottomColor: colors.border }]}>
        <TextInput
          value={groupName}
          onChangeText={setGroupName}
          placeholder="Group name"
          placeholderTextColor={colors.textSecondary}
          maxLength={60}
          style={[
            styles.input,
            { backgroundColor: colors.search, color: colors.text },
          ]}
        />
        <TextInput
          value={groupDescription}
          onChangeText={setGroupDescription}
          placeholder="Description (optional)"
          placeholderTextColor={colors.textSecondary}
          maxLength={200}
          style={[
            styles.input,
            { backgroundColor: colors.search, color: colors.text },
          ]}
        />
        <View style={[styles.searchBox, { backgroundColor: colors.search }]}>
          <Ionicons name="search" size={16} color={colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Filter contacts..."
            placeholderTextColor={colors.textSecondary}
            style={[styles.searchInput, { color: colors.text }]}
          />
        </View>
      </View>

      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 28 }} />
      ) : (
        <FlatList
          data={users}
          keyExtractor={(item) => item._id}
          renderItem={({ item }) => {
            const selected = selectedIds.includes(item._id);
            return (
              <TouchableOpacity onPress={() => toggleUser(item._id)} style={styles.userRow}>
                <UserAvatar src={item.avatar} name={item.name} size="md" />
                <View style={[styles.userBody, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.userName, { color: colors.text }]} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={[styles.userSub, { color: colors.textSecondary }]} numberOfLines={1}>
                    {item.email}
                  </Text>
                </View>
                <Ionicons
                  name={selected ? "checkmark-circle" : "ellipse-outline"}
                  size={23}
                  color={selected ? colors.primary : colors.textSecondary}
                  style={{ marginRight: 16 }}
                />
              </TouchableOpacity>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    height: 58,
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
  title: { fontSize: 17.5, fontWeight: "600" },
  subtitle: { fontSize: 11.5 },
  createBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    marginRight: 4,
  },
  createBtnText: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "600",
  },
  form: {
    padding: 14,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  input: {
    borderRadius: 10,
    paddingHorizontal: 14,
    height: 42,
    fontSize: 14.5,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 999,
    paddingHorizontal: 14,
    height: 38,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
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
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  userName: { fontSize: 15, fontWeight: "500" },
  userSub: { fontSize: 12, marginTop: 2 },
});
