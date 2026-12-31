import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  Alert,
  Modal,
  FlatList,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import { api } from "../services/api";
import { useStatusStore } from "../store/useStatusStore";
import { useColors } from "../store/useUIStore";
import { toast } from "../store/useToastStore";
import { UserAvatar } from "../components/common/UserAvatar";
import { formatStatusTime } from "../lib/formatters";

const STORY_DURATION_MS = 5000;

export function StatusViewerScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const colors = useColors();
  const group = route.params?.group;
  const markStatusViewedLocal = useStatusStore((s) => s.markStatusViewedLocal);
  const handleStatusDeleted = useStatusStore((s) => s.handleStatusDeleted);

  const [statuses, setStatuses] = useState(group?.statuses || []);
  const [index, setIndex] = useState(0);
  const [viewersOpen, setViewersOpen] = useState(false);

  const current = statuses[index];

  useEffect(() => {
    if (!current) {
      navigation.goBack();
      return;
    }
    if (!group?.isMine && !current.viewedByMe) {
      markStatusViewedLocal(current._id);
      api.post(`/statuses/${current._id}/view`).catch(() => {});
    }
  }, [current?._id]);

  useEffect(() => {
    if (viewersOpen || !current) return;
    const timer = setTimeout(() => {
      if (index < statuses.length - 1) {
        setIndex((i) => i + 1);
      } else {
        navigation.goBack();
      }
    }, STORY_DURATION_MS);
    return () => clearTimeout(timer);
  }, [index, statuses.length, viewersOpen, current?._id]);

  if (!current) return null;

  const goPrev = () => {
    if (index > 0) setIndex((i) => i - 1);
  };

  const goNext = () => {
    if (index < statuses.length - 1) setIndex((i) => i + 1);
    else navigation.goBack();
  };

  const handleDelete = () => {
    Alert.alert("Delete status", "Delete this status update?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await api.delete(`/statuses/${current._id}`);
            handleStatusDeleted({ statusId: current._id });
            const next = statuses.filter((s) => s._id !== current._id);
            if (next.length === 0) {
              navigation.goBack();
            } else {
              setStatuses(next);
              setIndex((i) => Math.min(i, next.length - 1));
            }
            toast.success("Status deleted");
          } catch {
            toast.error("Failed to delete status");
          }
        },
      },
    ]);
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor:
            current.type === "text" ? current.backgroundColor || "#5008C8" : "#09090b",
        },
      ]}
    >
      <SafeAreaView edges={["top"]} style={styles.overlayTop}>
        <View style={styles.progressRow}>
          {statuses.map((s, idx) => (
            <View key={s._id} style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: idx <= index ? "100%" : "0%" },
                ]}
              />
            </View>
          ))}
        </View>

        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.iconBtn}>
            <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <UserAvatar src={group?.user?.avatar} name={group?.user?.name} size="sm" />
          <View style={{ flex: 1 }}>
            <Text style={styles.ownerName} numberOfLines={1}>
              {group?.isMine ? "My status" : group?.user?.name}
            </Text>
            <Text style={styles.timeText}>{formatStatusTime(current.createdAt)}</Text>
          </View>
          {group?.isMine && (
            <TouchableOpacity onPress={handleDelete} style={styles.iconBtn}>
              <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          )}
        </View>
      </SafeAreaView>

      <View style={styles.stage}>
        {current.type === "image" && current.mediaUrl ? (
          <Image
            source={{ uri: current.mediaUrl }}
            resizeMode="contain"
            style={styles.image}
          />
        ) : current.type === "video" ? (
          <View style={styles.videoStub}>
            <Ionicons name="videocam-outline" size={44} color="#FFFFFF" />
            <Text style={styles.videoText}>
              Video status playback is available on the Orvix web app.
            </Text>
          </View>
        ) : (
          <Text style={styles.statusText}>{current.content}</Text>
        )}

        <View style={styles.tapZones}>
          <TouchableOpacity style={{ flex: 1 }} onPress={goPrev} />
          <TouchableOpacity style={{ flex: 1 }} onPress={goNext} />
        </View>
      </View>

      <SafeAreaView edges={["bottom"]} style={styles.footer}>
        {current.caption ? (
          <Text style={styles.caption}>{current.caption}</Text>
        ) : null}
        {group?.isMine && (
          <TouchableOpacity
            onPress={() => setViewersOpen(true)}
            style={styles.viewersBtn}
          >
            <Ionicons name="eye-outline" size={18} color="#FFFFFF" />
            <Text style={styles.viewersText}>
              {current.viewers?.length || 0} view
              {(current.viewers?.length || 0) === 1 ? "" : "s"}
            </Text>
          </TouchableOpacity>
        )}
      </SafeAreaView>

      <Modal
        transparent
        visible={viewersOpen}
        animationType="slide"
        onRequestClose={() => setViewersOpen(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setViewersOpen(false)}
          style={styles.modalBackdrop}
        >
          <View style={[styles.viewerSheet, { backgroundColor: colors.card }]}>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>
              Viewed by {current.viewers?.length || 0}
            </Text>
            <FlatList
              data={current.viewers || []}
              keyExtractor={(item, idx) => item.userId?._id || String(idx)}
              renderItem={({ item }) => (
                <View style={styles.viewerRow}>
                  <UserAvatar
                    src={item.userId?.avatar}
                    name={item.userId?.name}
                    size="sm"
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.viewerName, { color: colors.text }]}>
                      {item.userId?.name || "User"}
                    </Text>
                    <Text style={[styles.viewerTime, { color: colors.textSecondary }]}>
                      {formatStatusTime(item.viewedAt)}
                    </Text>
                  </View>
                </View>
              )}
              ListEmptyComponent={
                <Text style={[styles.noViewers, { color: colors.textSecondary }]}>
                  No views yet.
                </Text>
              }
            />
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  overlayTop: {
    zIndex: 10,
    paddingHorizontal: 10,
    paddingTop: 6,
  },
  progressRow: {
    flexDirection: "row",
    gap: 4,
    marginBottom: 10,
  },
  progressTrack: {
    flex: 1,
    height: 3,
    backgroundColor: "rgba(255,255,255,0.3)",
    borderRadius: 2,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: "#FFFFFF",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  ownerName: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  timeText: { color: "rgba(255,255,255,0.75)", fontSize: 12 },
  stage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  image: {
    width: "100%",
    height: "100%",
  },
  videoStub: {
    alignItems: "center",
    gap: 12,
  },
  videoText: {
    color: "#FFFFFF",
    fontSize: 14,
    textAlign: "center",
  },
  statusText: {
    color: "#FFFFFF",
    fontSize: 28,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 38,
  },
  tapZones: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: "row",
  },
  footer: {
    alignItems: "center",
    paddingHorizontal: 20,
    paddingBottom: 18,
    gap: 10,
  },
  caption: {
    color: "#FFFFFF",
    fontSize: 15,
    textAlign: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  viewersBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(0,0,0,0.35)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  viewersText: { color: "#FFFFFF", fontSize: 13.5, fontWeight: "600" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  viewerSheet: {
    maxHeight: "55%",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
  },
  sheetTitle: { fontSize: 16, fontWeight: "700", marginBottom: 12 },
  viewerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 8,
  },
  viewerName: { fontSize: 14.5, fontWeight: "500" },
  viewerTime: { fontSize: 12 },
  noViewers: { textAlign: "center", paddingVertical: 20, fontSize: 13 },
});
