import React from "react";
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useAuthStore } from "../../store/useAuthStore";
import { useCallStore } from "../../store/useCallStore";
import { UserAvatar } from "../common/UserAvatar";
import { isWebRTCAvailable } from "../../lib/webrtcNative";

export function IncomingCallModal() {
  const myId = useAuthStore((s) => s.user?._id?.toString());
  const incomingCall = useCallStore((s) => s.incomingCall);
  const acceptCall = useCallStore((s) => s.handlers.acceptCall);
  const declineCall = useCallStore((s) => s.handlers.declineCall);

  if (!incomingCall) return null;

  const isVideo = incomingCall.callType === "video";
  const caller = incomingCall.caller || { name: "Unknown", avatar: "" };
  const callerId = (caller._id || "").toString();

  // Other participants in the call (excluding caller & myself)
  const otherParticipants = (incomingCall.participants || []).filter((p) => {
    const pid = (p?._id || p)?.toString();
    return pid && pid !== callerId && pid !== myId;
  });

  return (
    <LinearGradient
      colors={["#091420", "#0d0d10", "#13091f"]}
      style={[StyleSheet.absoluteFill, { zIndex: 9995, elevation: 20 }]}
    >
      <SafeAreaView edges={["top", "bottom"]} style={styles.container}>
        <View style={styles.topEncrypted}>
          <Ionicons name="lock-closed" size={12} color="rgba(255,255,255,0.65)" />
          <Text style={styles.encryptedText}>Orvix peer-to-peer call</Text>
        </View>

        <View style={styles.center}>
          <View style={styles.avatarRingOuter}>
            <View style={styles.avatarRingInner}>
              <UserAvatar src={caller.avatar} name={caller.name} size={122} />
            </View>
          </View>

          <Text style={styles.callerName} numberOfLines={1}>
            {caller.name}
          </Text>
          <Text style={styles.callType}>
            Incoming {incomingCall.isGroupCall ? "group " : ""}
            {isVideo ? "video" : "voice"} call...
          </Text>

          {otherParticipants.length > 0 && (
            <View style={styles.participantsWrap}>
              <Text style={styles.participantsLabel}>
                With {otherParticipants.length} other
                {otherParticipants.length === 1 ? "" : "s"}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.participantsRow}
              >
                {otherParticipants.map((p) => (
                  <View key={(p._id || p).toString()} style={styles.participantChip}>
                    <UserAvatar src={p.avatar} name={p.name} size={26} />
                    <Text style={styles.participantName} numberOfLines={1}>
                      {p.name}
                    </Text>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {!isWebRTCAvailable && (
            <Text style={styles.devWarning}>
              Install the Orvix preview APK to answer live WebRTC calls.
            </Text>
          )}
        </View>

        <View style={styles.bottomRow}>
          <View style={styles.btnWrap}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => declineCall?.()}
              style={[styles.circleBtn, { backgroundColor: "#ea0038" }]}
            >
              <Ionicons
                name="call"
                size={28}
                color="#FFFFFF"
                style={{ transform: [{ rotate: "135deg" }] }}
              />
            </TouchableOpacity>
            <Text style={styles.btnLabel}>Decline</Text>
          </View>

          <View style={styles.btnWrap}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => acceptCall?.()}
              style={[styles.circleBtn, { backgroundColor: "#22c55e" }]}
            >
              <Ionicons name={isVideo ? "videocam" : "call"} size={28} color="#FFFFFF" />
            </TouchableOpacity>
            <Text style={styles.btnLabel}>Accept</Text>
          </View>
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingVertical: 18,
    zIndex: 9995,
  },
  topEncrypted: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 8,
  },
  encryptedText: {
    color: "rgba(255,255,255,0.65)",
    fontSize: 12.5,
  },
  center: {
    alignItems: "center",
    paddingHorizontal: 12,
  },
  avatarRingOuter: {
    padding: 14,
    borderRadius: 999,
    backgroundColor: "rgba(0,136,248,0.12)",
  },
  avatarRingInner: {
    padding: 8,
    borderRadius: 999,
    backgroundColor: "rgba(120,24,248,0.22)",
  },
  callerName: {
    color: "#FFFFFF",
    fontSize: 28,
    fontWeight: "700",
    marginTop: 22,
    textAlign: "center",
  },
  callType: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 15.5,
    marginTop: 6,
  },
  participantsWrap: {
    marginTop: 22,
    alignItems: "center",
    width: "100%",
  },
  participantsLabel: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 12,
    marginBottom: 8,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  participantsRow: {
    gap: 8,
    paddingHorizontal: 8,
  },
  participantChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: 999,
    paddingVertical: 5,
    paddingLeft: 5,
    paddingRight: 12,
    maxWidth: 160,
  },
  participantName: {
    color: "#FFFFFF",
    fontSize: 12.5,
    fontWeight: "500",
  },
  devWarning: {
    marginTop: 18,
    color: "#fbbf24",
    fontSize: 12,
    textAlign: "center",
  },
  bottomRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    paddingBottom: 24,
  },
  btnWrap: {
    alignItems: "center",
    gap: 10,
  },
  circleBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
  },
  btnLabel: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "500",
  },
});
