import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  Linking,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/useAuthStore";
import { useChatStore } from "../../store/useChatStore";
import { toast } from "../../store/useToastStore";

export function ViewOnceModal({ message, onClose }) {
  const myId = useAuthStore((s) => s.user?._id?.toString());
  const markViewOnceOpened = useChatStore((s) => s.markViewOnceOpened);
  const [loading, setLoading] = useState(false);
  const [mediaData, setMediaData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!message) {
      setMediaData(null);
      setError("");
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError("");

    api
      .post(`/messages/${message._id}/view-once`)
      .then(({ data }) => {
        if (cancelled) return;
        setMediaData(data);
        markViewOnceOpened({
          messageId: message._id,
          conversationId: (message.conversationId?._id || message.conversationId).toString(),
          userId: myId,
          viewedAt: data.viewedAt,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err.userMessage || "This media has already been opened.";
        setError(msg);
        toast.error(msg);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [message?._id]);

  if (!message) return null;

  return (
    <Modal visible={Boolean(message)} animationType="fade" onRequestClose={onClose}>
      <View style={styles.container}>
        <SafeAreaView edges={["top"]} style={styles.header}>
          <View style={styles.titleRow}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>1</Text>
            </View>
            <Text style={styles.title} numberOfLines={1}>
              {message.senderId?.name || "View once"} • One-time view
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </TouchableOpacity>
        </SafeAreaView>

        <View style={styles.stage}>
          {loading ? (
            <>
              <ActivityIndicator size="large" color="#7818f8" />
              <Text style={styles.hint}>Opening view-once media...</Text>
            </>
          ) : error ? (
            <Text style={styles.hint}>{error}</Text>
          ) : mediaData?.type === "video" && mediaData?.mediaUrl ? (
            <TouchableOpacity
              onPress={() => Linking.openURL(mediaData.mediaUrl)}
              style={styles.videoBtn}
            >
              <Ionicons name="play-circle" size={64} color="#0088f8" />
              <Text style={styles.videoText}>Tap to play video</Text>
            </TouchableOpacity>
          ) : mediaData?.mediaUrl ? (
            <Image
              source={{ uri: mediaData.mediaUrl }}
              resizeMode="contain"
              style={{ width: "100%", height: "100%" }}
            />
          ) : null}
        </View>

        {mediaData?.text ? (
          <SafeAreaView edges={["bottom"]}>
            <Text style={styles.caption}>{mediaData.text}</Text>
          </SafeAreaView>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.12)",
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  badge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#0088f8",
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: "#0088f8", fontSize: 12, fontWeight: "700" },
  title: { color: "#FFFFFF", fontSize: 14, fontWeight: "500", flex: 1 },
  iconBtn: { padding: 6 },
  stage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    gap: 12,
  },
  hint: { color: "rgba(255,255,255,0.7)", fontSize: 14, textAlign: "center" },
  videoBtn: { alignItems: "center", gap: 10 },
  videoText: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  caption: {
    color: "#FFFFFF",
    fontSize: 15,
    textAlign: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
});
