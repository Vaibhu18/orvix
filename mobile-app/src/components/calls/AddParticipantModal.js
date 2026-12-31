import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, FlatList, Modal, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../services/api";
import { useCallStore } from "../../store/useCallStore";
import { useColors } from "../../store/useUIStore";
import { UserAvatar } from "../common/UserAvatar";

export function AddParticipantModal({ visible, onClose }) {
  const colors = useColors();
  const activeCall = useCallStore((s) => s.activeCall);
  const addParticipant = useCallStore((s) => s.handlers.addParticipant);
  const [users, setUsers] = useState([]);

  useEffect(() => {
    if (!visible) return;
    api
      .get("/users/search", { params: { q: "" } })
      .then(({ data }) => {
        const existing = new Set(
          (activeCall?.participants || []).map((p) => (p._id || p).toString())
        );
        setUsers((data.users || []).filter((u) => !existing.has(u._id)));
      })
      .catch(() => {});
  }, [visible]);

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity
        activeOpacity={1}
        onPress={onClose}
        style={styles.backdrop}
      >
        <View
          style={[
            styles.sheet,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.text }]}>
              Add participant to call
            </Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={22} color={colors.icon} />
            </TouchableOpacity>
          </View>
          <FlatList
            data={users}
            keyExtractor={(item) => item._id}
            renderItem={({ item }) => (
              <TouchableOpacity
                onPress={() => {
                  addParticipant?.(item);
                  onClose();
                }}
                style={styles.row}
              >
                <UserAvatar
                  src={item.avatar}
                  name={item.name}
                  size="sm"
                  showOnline
                  isOnline={item.isOnline}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text
                    style={[styles.email, { color: colors.textSecondary }]}
                    numberOfLines={1}
                  >
                    {item.email}
                  </Text>
                </View>
                <Ionicons name="person-add-outline" size={18} color={colors.primary} />
              </TouchableOpacity>
            )}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: colors.textSecondary }]}>
                No other users available.
              </Text>
            }
          />
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "60%",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    paddingBottom: 20,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 16, fontWeight: "700" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  name: { fontSize: 15, fontWeight: "500" },
  email: { fontSize: 12, marginTop: 1 },
  empty: { textAlign: "center", padding: 28, fontSize: 13 },
});
