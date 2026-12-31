import React from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Alert,
  RefreshControl,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuthStore } from "../store/useAuthStore";
import { useCallStore } from "../store/useCallStore";
import { useColors } from "../store/useUIStore";
import { toast } from "../store/useToastStore";
import { UserAvatar } from "../components/common/UserAvatar";
import { formatCallTime, formatDuration } from "../lib/formatters";

export function CallsScreen() {
  const colors = useColors();
  const myId = useAuthStore((s) => s.user?._id?.toString());
  const callLogs = useCallStore((s) => s.callLogs);
  const loadingLogs = useCallStore((s) => s.loadingLogs);
  const fetchCallLogs = useCallStore((s) => s.fetchCallLogs);
  const clearCallLogs = useCallStore((s) => s.clearCallLogs);
  const deleteCallLog = useCallStore((s) => s.deleteCallLog);
  const startCall = useCallStore((s) => s.handlers.startCall);

  const handleClear = () => {
    Alert.alert("Clear call history", "Remove all calls from your history?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: async () => {
          try {
            await clearCallLogs();
            toast.success("Call history cleared");
          } catch {
            toast.error("Failed to clear call history");
          }
        },
      },
    ]);
  };

  const handleDeleteOne = (log) => {
    Alert.alert("Remove call log", "Delete this call entry?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteCallLog(log._id);
          } catch {
            toast.error("Failed to delete call log");
          }
        },
      },
    ]);
  };

  const handleCallback = (log) => {
    const isOutgoing = log.callerId?._id?.toString() === myId;
    const targets = isOutgoing
      ? log.receiverIds || []
      : [
          log.callerId,
          ...(log.receiverIds || []).filter((r) => r?._id?.toString() !== myId),
        ];
    const validTargets = targets.filter((t) => t && t._id?.toString() !== myId);
    if (validTargets.length === 0) return;

    startCall?.({
      targetUsers: validTargets,
      conversationId: log.conversationId?._id || log.conversationId,
      callType: log.callType,
      isGroupCall: log.isGroupCall,
    });
  };

  const renderItem = ({ item: log }) => {
    const isOutgoing = log.callerId?._id?.toString() === myId;
    const isMissed =
      !isOutgoing &&
      (log.status === "missed" || log.status === "declined" || log.status === "ringing");
    const peer = log.isGroupCall
      ? null
      : isOutgoing
      ? log.receiverIds?.[0]
      : log.callerId;
    const title = log.isGroupCall
      ? log.conversationId?.groupName || "Group call"
      : peer?.name || "Unknown user";
    const avatar = log.isGroupCall ? log.conversationId?.groupIcon : peer?.avatar;

    return (
      <TouchableOpacity
        activeOpacity={0.7}
        onLongPress={() => handleDeleteOne(log)}
        style={styles.row}
      >
        <UserAvatar src={avatar} name={title} isGroup={log.isGroupCall} size="lg" />
        <View style={[styles.rowBody, { borderBottomColor: colors.border }]}>
          <Text
            numberOfLines={1}
            style={[
              styles.title,
              { color: isMissed ? colors.dangerColor : colors.text },
            ]}
          >
            {title}
          </Text>
          <View style={styles.metaRow}>
            <Ionicons
              name={isOutgoing ? "arrow-up-outline" : "arrow-down-outline"}
              size={14}
              color={isMissed ? colors.dangerColor : colors.primary}
            />
            <Text style={[styles.metaText, { color: colors.textSecondary }]} numberOfLines={1}>
              {isOutgoing ? "Outgoing" : isMissed ? "Missed" : "Incoming"} •{" "}
              {formatCallTime(log.startedAt)}
              {log.duration > 0 ? ` (${formatDuration(log.duration)})` : ""}
            </Text>
          </View>
        </View>
        <TouchableOpacity
          onPress={() => handleCallback(log)}
          style={styles.callBtn}
        >
          <Ionicons
            name={log.callType === "video" ? "videocam-outline" : "call-outline"}
            size={21}
            color={colors.primary}
          />
        </TouchableOpacity>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView edges={["top"]} style={[styles.container, { backgroundColor: colors.panel }]}>
      <View style={[styles.header, { backgroundColor: colors.header }]}>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Calls</Text>
        {callLogs.length > 0 && (
          <TouchableOpacity onPress={handleClear} style={styles.iconBtn}>
            <Ionicons name="trash-outline" size={21} color={colors.icon} />
          </TouchableOpacity>
        )}
      </View>

      <FlatList
        data={callLogs}
        keyExtractor={(item) => item._id}
        renderItem={renderItem}
        refreshControl={
          <RefreshControl
            refreshing={loadingLogs}
            onRefresh={fetchCallLogs}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        contentContainerStyle={callLogs.length === 0 ? styles.emptyContainer : { paddingBottom: 24 }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="call-outline" size={48} color={colors.textSecondary + "66"} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No recent calls</Text>
            <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
              Your Orvix voice and video call history will appear here.
            </Text>
          </View>
        }
      />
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
  headerTitle: {
    fontSize: 22,
    fontWeight: "700",
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 14,
    paddingRight: 8,
    gap: 12,
  },
  rowBody: {
    flex: 1,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: {
    fontSize: 15.5,
    fontWeight: "500",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 4,
  },
  metaText: {
    fontSize: 12.5,
    flex: 1,
  },
  callBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyContainer: {
    flexGrow: 1,
  },
  emptyBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 36,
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
});
