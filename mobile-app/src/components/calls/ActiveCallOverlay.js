import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useCallStore } from "../../store/useCallStore";
import { RTCView } from "../../lib/webrtcNative";
import { UserAvatar } from "../common/UserAvatar";
import { AddParticipantModal } from "./AddParticipantModal";
import { formatDuration } from "../../lib/formatters";

function SignalBars({ quality }) {
  const activeColor =
    quality === "poor" ? "#f59e0b" : quality === "fair" ? "#fde047" : "#0088f8";
  return (
    <View style={styles.signalWrap}>
      <View style={[styles.bar, { height: 5, backgroundColor: activeColor }]} />
      <View
        style={[
          styles.bar,
          {
            height: 8,
            backgroundColor: quality === "poor" ? "rgba(255,255,255,0.25)" : activeColor,
          },
        ]}
      />
      <View
        style={[
          styles.bar,
          {
            height: 11,
            backgroundColor: quality === "good" ? activeColor : "rgba(255,255,255,0.25)",
          },
        ]}
      />
    </View>
  );
}

export function ActiveCallOverlay() {
  const activeCall = useCallStore((s) => s.activeCall);
  const minimized = useCallStore((s) => s.minimized);
  const setMinimized = useCallStore((s) => s.setMinimized);
  const localStream = useCallStore((s) => s.localStream);
  const remoteStreams = useCallStore((s) => s.remoteStreams);
  const remoteMediaStates = useCallStore((s) => s.remoteMediaStates);
  const audioEnabled = useCallStore((s) => s.audioEnabled);
  const videoEnabled = useCallStore((s) => s.videoEnabled);
  const facingMode = useCallStore((s) => s.facingMode);
  const networkQuality = useCallStore((s) => s.networkQuality);
  const handlers = useCallStore((s) => s.handlers);

  const [elapsed, setElapsed] = useState(0);
  const [swapped, setSwapped] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  useEffect(() => {
    if (!activeCall || activeCall.status !== "connected") {
      setElapsed(0);
      return;
    }
    const base = activeCall.connectedAt || Date.now();
    const tick = () => setElapsed(Math.floor((Date.now() - base) / 1000));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [activeCall?.status, activeCall?.connectedAt]);

  if (!activeCall) return null;

  const isVideo = activeCall.callType === "video";
  const remoteEntries = Object.entries(remoteStreams);
  const primaryPeer = activeCall.remoteUser || activeCall.participants?.[0];
  const primaryRemoteId = remoteEntries[0]?.[0];
  const primaryRemoteStream = remoteEntries[0]?.[1];
  const primaryRemoteState = primaryRemoteId ? remoteMediaStates[primaryRemoteId] : null;

  const statusText =
    activeCall.status === "connected"
      ? formatDuration(elapsed)
      : activeCall.status === "ringing"
      ? "Ringing..."
      : "Calling...";

  if (minimized) {
    return (
      <View style={styles.miniBar}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => setMinimized(false)}
          style={styles.miniInfo}
        >
          <UserAvatar
            src={primaryPeer?.avatar}
            name={primaryPeer?.name || "Call"}
            size="sm"
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.miniName} numberOfLines={1}>
              {activeCall.isGroupCall ? "Group call" : primaryPeer?.name || "Call"}
            </Text>
            <View style={styles.miniStatusRow}>
              <Text style={styles.miniStatus}>{statusText}</Text>
              {activeCall.status === "connected" && (
                <SignalBars quality={networkQuality} />
              )}
            </View>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => handlers.toggleAudio?.()}
          style={[
            styles.miniBtn,
            { backgroundColor: audioEnabled ? "rgba(255,255,255,0.14)" : "#FFFFFF" },
          ]}
        >
          <Ionicons
            name={audioEnabled ? "mic" : "mic-off"}
            size={16}
            color={audioEnabled ? "#FFFFFF" : "#111114"}
          />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => handlers.endCall?.()}
          style={[styles.miniBtn, { backgroundColor: "#ea0038", paddingHorizontal: 14 }]}
        >
          <Ionicons
            name="call"
            size={16}
            color="#FFFFFF"
            style={{ transform: [{ rotate: "135deg" }] }}
          />
        </TouchableOpacity>
      </View>
    );
  }

  const localUrl = localStream?.toURL?.();
  const remoteHasVideo =
    primaryRemoteStream &&
    primaryRemoteStream.getVideoTracks?.().length > 0 &&
    primaryRemoteState?.videoEnabled !== false;
  const showLocalMain =
    isVideo && ((swapped && remoteEntries.length === 1) || remoteEntries.length === 0);

  return (
    <View style={styles.overlay}>
      <SafeAreaView edges={["top"]} style={styles.topBar}>
        <TouchableOpacity
          onPress={() => setMinimized(true)}
          style={styles.topIconBtn}
        >
          <Ionicons name="chevron-down" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={styles.topCenter}>
          <Text style={styles.topTitle} numberOfLines={1}>
            {activeCall.isGroupCall
              ? `Group ${isVideo ? "Video" : "Voice"} Call`
              : primaryPeer?.name || "Call"}
          </Text>
          <View style={styles.topMeta}>
            <Text style={styles.topStatus}>{statusText}</Text>
            {activeCall.status === "connected" && (
              <SignalBars quality={networkQuality} />
            )}
          </View>
        </View>
        <TouchableOpacity
          onPress={() => setAddOpen(true)}
          style={styles.topIconBtn}
        >
          <Ionicons name="person-add-outline" size={20} color="#FFFFFF" />
        </TouchableOpacity>
      </SafeAreaView>

      <View style={styles.stage}>
        {isVideo && RTCView && showLocalMain && localUrl && videoEnabled ? (
          <RTCView
            streamURL={localUrl}
            objectFit="cover"
            mirror={facingMode !== "environment"}
            style={StyleSheet.absoluteFill}
          />
        ) : isVideo && RTCView && remoteEntries.length > 0 ? (
          <View style={styles.grid}>
            {remoteEntries.map(([peerId, stream]) => {
              const peerUser =
                activeCall.participants?.find((p) => p._id === peerId) || primaryPeer;
              const pState = remoteMediaStates[peerId];
              const hasVid =
                stream?.getVideoTracks?.().length > 0 && pState?.videoEnabled !== false;
              const sUrl = stream?.toURL?.();
              return (
                <View key={peerId} style={styles.tile}>
                  {hasVid && sUrl ? (
                    <RTCView
                      streamURL={sUrl}
                      objectFit="cover"
                      style={StyleSheet.absoluteFill}
                    />
                  ) : (
                    <View style={styles.avatarTile}>
                      <UserAvatar
                        src={peerUser?.avatar}
                        name={peerUser?.name || "User"}
                        size="2xl"
                      />
                      <Text style={styles.tileName}>{peerUser?.name}</Text>
                    </View>
                  )}
                  {pState?.audioEnabled === false && (
                    <View style={styles.mutedPill}>
                      <Ionicons name="mic-off" size={13} color="#f87171" />
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        ) : (
          <View style={styles.voiceCenter}>
            <UserAvatar
              src={primaryPeer?.avatar}
              name={primaryPeer?.name || "User"}
              size={132}
            />
            <Text style={styles.voiceName}>{primaryPeer?.name || "Participant"}</Text>
            <Text style={styles.voiceStatus}>{statusText}</Text>
          </View>
        )}

        {/* PiP preview (tap to swap local/remote in 1-to-1 video calls) */}
        {isVideo && RTCView && remoteEntries.length === 1 && localUrl && (
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => setSwapped((v) => !v)}
            style={styles.pip}
          >
            {swapped && remoteHasVideo ? (
              <RTCView
                streamURL={primaryRemoteStream.toURL()}
                objectFit="cover"
                zOrder={1}
                style={StyleSheet.absoluteFill}
              />
            ) : !swapped && videoEnabled ? (
              <RTCView
                streamURL={localUrl}
                objectFit="cover"
                mirror={facingMode !== "environment"}
                zOrder={1}
                style={StyleSheet.absoluteFill}
              />
            ) : (
              <View style={styles.pipFallback}>
                <Ionicons name="videocam-off" size={22} color="rgba(255,255,255,0.65)" />
              </View>
            )}
          </TouchableOpacity>
        )}
      </View>

      <SafeAreaView edges={["bottom"]} style={styles.controlsWrap}>
        <View style={styles.controlsBar}>
          <TouchableOpacity
            onPress={() => handlers.toggleAudio?.()}
            style={[
              styles.ctrlBtn,
              { backgroundColor: audioEnabled ? "rgba(255,255,255,0.14)" : "#FFFFFF" },
            ]}
          >
            <Ionicons
              name={audioEnabled ? "mic" : "mic-off"}
              size={22}
              color={audioEnabled ? "#FFFFFF" : "#111114"}
            />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => handlers.toggleVideo?.()}
            style={[
              styles.ctrlBtn,
              { backgroundColor: videoEnabled ? "rgba(255,255,255,0.14)" : "#FFFFFF" },
            ]}
          >
            <Ionicons
              name={videoEnabled ? "videocam" : "videocam-off"}
              size={22}
              color={videoEnabled ? "#FFFFFF" : "#111114"}
            />
          </TouchableOpacity>

          {isVideo && (
            <TouchableOpacity
              onPress={() => handlers.switchCamera?.()}
              style={[styles.ctrlBtn, { backgroundColor: "rgba(255,255,255,0.14)" }]}
            >
              <Ionicons name="camera-reverse-outline" size={22} color="#FFFFFF" />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            onPress={() => handlers.endCall?.()}
            style={[styles.ctrlBtn, styles.endBtn]}
          >
            <Ionicons
              name="call"
              size={24}
              color="#FFFFFF"
              style={{ transform: [{ rotate: "135deg" }] }}
            />
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      <AddParticipantModal visible={addOpen} onClose={() => setAddOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9980,
    backgroundColor: "#0d0d10",
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingBottom: 10,
    backgroundColor: "rgba(17,17,20,0.85)",
    zIndex: 10,
  },
  topIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  topCenter: { flex: 1, alignItems: "center" },
  topTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "600" },
  topMeta: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  topStatus: { color: "rgba(255,255,255,0.7)", fontSize: 12.5 },
  signalWrap: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: 12 },
  bar: { width: 3, borderRadius: 1.5 },
  stage: { flex: 1, position: "relative" },
  grid: { flex: 1, gap: 4, padding: 4 },
  tile: {
    flex: 1,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#18181f",
  },
  avatarTile: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  tileName: { color: "#FFFFFF", fontSize: 16, fontWeight: "600" },
  mutedPill: {
    position: "absolute",
    bottom: 10,
    left: 10,
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 999,
    padding: 6,
  },
  voiceCenter: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  voiceName: { color: "#FFFFFF", fontSize: 22, fontWeight: "700", marginTop: 6 },
  voiceStatus: { color: "rgba(255,255,255,0.68)", fontSize: 14 },
  pip: {
    position: "absolute",
    right: 14,
    bottom: 14,
    width: 112,
    height: 158,
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.28)",
    backgroundColor: "#1b1b24",
    zIndex: 20,
  },
  pipFallback: { flex: 1, alignItems: "center", justifyContent: "center" },
  controlsWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 18,
    backgroundColor: "rgba(17,17,20,0.92)",
  },
  controlsBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-evenly",
  },
  ctrlBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
  },
  endBtn: {
    width: 66,
    backgroundColor: "#ea0038",
  },
  miniBar: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 72,
    zIndex: 9980,
    backgroundColor: "#1b1b24",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    paddingVertical: 8,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 10,
  },
  miniInfo: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  miniName: { color: "#FFFFFF", fontSize: 13.5, fontWeight: "600" },
  miniStatusRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  miniStatus: { color: "#60b4ff", fontSize: 11.5 },
  miniBtn: {
    height: 36,
    minWidth: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
});
