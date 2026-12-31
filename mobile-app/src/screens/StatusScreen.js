import React from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useAuthStore } from "../store/useAuthStore";
import { useStatusStore } from "../store/useStatusStore";
import { useColors } from "../store/useUIStore";
import { UserAvatar } from "../components/common/UserAvatar";
import { formatStatusTime } from "../lib/formatters";

export function StatusScreen() {
  const navigation = useNavigation();
  const colors = useColors();
  const user = useAuthStore((s) => s.user);
  const myStatuses = useStatusStore((s) => s.myStatuses);
  const others = useStatusStore((s) => s.others);
  const loading = useStatusStore((s) => s.loading);
  const fetchStatuses = useStatusStore((s) => s.fetchStatuses);

  const recentUnviewed = others.filter((g) => g.hasUnviewed);
  const viewed = others.filter((g) => !g.hasUnviewed);
  const latestMy = myStatuses[myStatuses.length - 1];

  const openGroup = (group) => {
    navigation.navigate("StatusViewer", { group });
  };

  return (
    <SafeAreaView edges={["top"]} style={[styles.container, { backgroundColor: colors.panel }]}>
      <View style={[styles.header, { backgroundColor: colors.header }]}>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Status</Text>
        <TouchableOpacity
          onPress={() => navigation.navigate("CreateStatus")}
          style={styles.iconBtn}
        >
          <Ionicons name="add" size={26} color={colors.icon} />
        </TouchableOpacity>
      </View>

      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={fetchStatuses}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        contentContainerStyle={{ paddingBottom: 92 }}
      >
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => {
            if (myStatuses.length > 0) {
              openGroup({ user, statuses: myStatuses, isMine: true });
            } else {
              navigation.navigate("CreateStatus");
            }
          }}
          style={styles.myRow}
        >
          <View>
            <View
              style={[
                styles.ring,
                {
                  borderColor: myStatuses.length > 0 ? colors.primary : "transparent",
                },
              ]}
            >
              <UserAvatar src={user?.avatar} name={user?.name} size="lg" />
            </View>
            {myStatuses.length === 0 && (
              <View
                style={[
                  styles.plusBadge,
                  { backgroundColor: colors.primary, borderColor: colors.panel },
                ]}
              >
                <Ionicons name="add" size={13} color="#FFFFFF" />
              </View>
            )}
          </View>
          <View style={styles.rowText}>
            <Text style={[styles.name, { color: colors.text }]}>My status</Text>
            <Text style={[styles.sub, { color: colors.textSecondary }]}>
              {latestMy
                ? `${myStatuses.length} update${myStatuses.length > 1 ? "s" : ""} • ${formatStatusTime(latestMy.createdAt)}`
                : "Tap to add a status update"}
            </Text>
          </View>
        </TouchableOpacity>

        {recentUnviewed.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionLabel, { color: colors.primary }]}>Recent</Text>
            {recentUnviewed.map((group) => (
              <TouchableOpacity
                key={group.user._id}
                onPress={() =>
                  openGroup({
                    user: group.user,
                    statuses: group.statuses,
                    isMine: false,
                  })
                }
                style={styles.itemRow}
              >
                <View style={[styles.ring, { borderColor: colors.primary }]}>
                  <UserAvatar src={group.user.avatar} name={group.user.name} size="lg" />
                </View>
                <View style={[styles.itemBody, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                    {group.user.name}
                  </Text>
                  <Text style={[styles.sub, { color: colors.textSecondary }]}>
                    {formatStatusTime(group.latestAt)}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {viewed.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>Viewed</Text>
            {viewed.map((group) => (
              <TouchableOpacity
                key={group.user._id}
                onPress={() =>
                  openGroup({
                    user: group.user,
                    statuses: group.statuses,
                    isMine: false,
                  })
                }
                style={styles.itemRow}
              >
                <View style={[styles.ring, { borderColor: colors.textSecondary + "66" }]}>
                  <UserAvatar src={group.user.avatar} name={group.user.name} size="lg" />
                </View>
                <View style={[styles.itemBody, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                    {group.user.name}
                  </Text>
                  <Text style={[styles.sub, { color: colors.textSecondary }]}>
                    {formatStatusTime(group.latestAt)}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {others.length === 0 && myStatuses.length === 0 && (
          <Text style={[styles.emptyHint, { color: colors.textSecondary }]}>
            Status updates disappear automatically after 24 hours.
          </Text>
        )}
      </ScrollView>

      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => navigation.navigate("CreateStatus")}
        style={[styles.fab, { backgroundColor: colors.primary }]}
      >
        <Ionicons name="pencil" size={22} color="#FFFFFF" />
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
  headerTitle: { fontSize: 22, fontWeight: "700" },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  myRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  ring: {
    padding: 2,
    borderRadius: 999,
    borderWidth: 2,
  },
  plusBadge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  rowText: { flex: 1 },
  name: { fontSize: 15.5, fontWeight: "600" },
  sub: { fontSize: 12.5, marginTop: 2 },
  section: { marginTop: 10 },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 14,
    gap: 12,
  },
  itemBody: {
    flex: 1,
    paddingVertical: 12,
    paddingRight: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  emptyHint: {
    textAlign: "center",
    paddingHorizontal: 32,
    paddingVertical: 36,
    fontSize: 13,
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
