import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useCallStore } from "../../store/useCallStore";
import { UserAvatar } from "../common/UserAvatar";
import { isWebRTCAvailable } from "../../lib/webrtcNative";

export function IncomingCallModal() {
  const incomingCall = useCallStore((s) => s.incomingCall);
  const acceptCall = useCallStore((s) => s.handlers.acceptCall);
  const declineCall = useCallStore((s) => s.handlers.declineCall);
  const insets = useSafeAreaInsets();

  if (!incomingCall) return null;

  const isVideo = incomingCall.callType === "video";

  return (
    <View style={[styles.container, { top: Math.max(insets.top + 8, 16) }]}>
      <View style={styles.row}>
        <UserAvatar
          src={incomingCall.caller?.avatar}
          name={incomingCall.caller?.name || "Caller"}
          size="lg"
        />
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>
            {incomingCall.caller?.name || "Unknown"}
          </Text>
          <Text style={styles.subtitle}>
            Incoming {incomingCall.isGroupCall ? "group " : ""}
            {isVideo ? "video" : "voice"} call...
          </Text>
          {!isWebRTCAvailable && (
            <Text style={styles.hint}>
              Dev build required to answer live calls
            </Text>
          )}
        </View>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => declineCall?.()}
          style={[styles.btn, { backgroundColor: "#ea0038" }]}
        >
          <Ionicons name="close" size={20} color="#FFFFFF" />
          <Text style={styles.btnText}>Decline</Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => acceptCall?.()}
          style={[styles.btn, { backgroundColor: "#0088f8" }]}
        >
          <Ionicons name={isVideo ? "videocam" : "call"} size={18} color="#FFFFFF" />
          <Text style={styles.btnText}>Accept</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    left: 14,
    right: 14,
    zIndex: 9990,
    backgroundColor: "#1b1b24",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    padding: 16,
    shadowColor: "#000",
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  name: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "600",
  },
  subtitle: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 12.5,
    marginTop: 2,
  },
  hint: {
    color: "#fbbf24",
    fontSize: 11,
    marginTop: 2,
  },
  actions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 14,
  },
  btn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 11,
    borderRadius: 999,
  },
  btnText: {
    color: "#FFFFFF",
    fontSize: 14.5,
    fontWeight: "600",
  },
});
