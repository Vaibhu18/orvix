import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, Modal, FlatList, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuthStore } from "../../store/useAuthStore";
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
  const myId = useAuthStore((s) => s.user?._id?.toString());
  const activeCall = useCallStore((s) => s.activeCall);
  const minimized = useCallStore((s) => s.minimized);
  const setMinimized = useCallStore((s) => s.setMinimized);
  const localStream = useCallStore((s) => s.localStream);
  const remoteStreams = useCallStore((s) => s.remoteStreams);
  const remoteMediaStates = useCallStore((s) => s.remoteMediaStates);
  useCallStore((s) => s.streamRevision); // subscribe so track updates re-render without remounting RTCView
  const audioEnabled = useCallStore((s) => s.audioEnabled);
  const videoEnabled = useCallStore((s) => s.videoEnabled);
  const facingMode = useCallStore((s) => s.facingMode);
  const networkQuality = useCallStore((s) => s.networkQuality);
  const connectionDetail = useCallStore((s) => s.connectionDetail);
  const handlers = useCallStore((s) => s.handlers);

  const [elapsed, setElapsed] = useState(0);
  const [swapped, setSwapped] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [participantsOpen, setParticipantsOpen] = useState(false);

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
  const allParticipants = activeCall.participants || [];
  const joinedSet = new Set((activeCall.joinedIds || []).map(String));
  const invitedSet = new Set((activeCall.invitedIds || []).map(String));
  const hostId = (activeCall.caller?._id || activeCall.caller || "").toString();

  // Remote participants = everyone in the call except myself (never show myself as a remote peer!)
  const remoteParticipants = allParticipants.filter(
    (p) => (p?._id || p)?.toString() !== myId
  );

  const remoteEntries = Object.entries(remoteStreams).filter(([pid]) => pid !== myId);
  const primaryPeer =
    activeCall.remoteUser && (activeCall.remoteUser._id || "").toString() !== myId
      ? activeCall.remoteUser
      : remoteParticipants[0] || activeCall.caller;

  const primaryRemoteId = remoteEntries[0]?.[0];
  const primaryRemoteStream = remoteEntries[0]?.[1];
  const primaryRemoteState = primaryRemoteId ? remoteMediaStates[primaryRemoteId] : null;
  const localUrl = localStream?.toURL?.();

  const headerTitle = activeCall.isGroupCall
    ? `Group ${isVideo ? "Video" : "Voice"} Call`
    : primaryPeer?.name || "Call";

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
          <UserAvatar src={primaryPeer?.avatar} name={primaryPeer?.name || "Call"} size="sm" />
          <View style={{ flex: 1 }}>
            <Text style={styles.miniName} numberOfLines={1}>
              {headerTitle}
            </Text>
            <View style={styles.miniStatusRow}>
              <Text style={styles.miniStatus}>{statusText}</Text>
              {activeCall.status === "connected" && <SignalBars quality={networkQuality} />}
              {allParticipants.length > 2 && (
                <Text style={styles.miniCount}>• {allParticipants.length} in call</Text>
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

  const isOneToOneConnected = remoteEntries.length === 1 && !activeCall.isGroupCall;
  const isWaitingForRemote = remoteEntries.length === 0;
  const remoteHasVideo =
    Boolean(primaryRemoteStream?.getVideoTracks?.().length) &&
    primaryRemoteState?.videoEnabled !== false;

  const renderRemoteTile = (peerId, stream, compact = false) => {
    const peerUser =
      allParticipants.find((p) => (p?._id || p)?.toString() === peerId) || primaryPeer;
    const pState = remoteMediaStates[peerId];
    const hasVid =
      Boolean(stream?.getVideoTracks?.().length) && pState?.videoEnabled !== false;
    const sUrl = stream?.toURL?.();

    return (
      <View key={peerId} style={styles.tile}>
        {hasVid && sUrl && RTCView ? (
          <RTCView
            streamURL={sUrl}
            objectFit="cover"
            zOrder={0}
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <View style={styles.avatarTile}>
            <UserAvatar
              src={peerUser?.avatar}
              name={peerUser?.name || "Participant"}
              size={compact ? "xl" : "2xl"}
            />
            <Text style={styles.tileName} numberOfLines={1}>
              {peerUser?.name || "Participant"}
            </Text>
          </View>
        )}

        <View style={styles.tileLabel}>
          <Text style={styles.tileLabelText} numberOfLines={1}>
            {peerUser?.name || "Participant"}
          </Text>
          {pState?.audioEnabled === false && (
            <Ionicons name="mic-off" size={12} color="#f87171" />
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={styles.overlay}>
      <View style={styles.stage}>
        {/* MAIN VIDEO / VOICE STAGE */}
        {isVideo && RTCView && isWaitingForRemote ? (
          /* WhatsApp-style outgoing/ringing video call: live camera full-screen + callee info overlay */
          <View style={StyleSheet.absoluteFill}>
            {localUrl && videoEnabled ? (
              <RTCView
                key={localUrl}
                streamURL={localUrl}
                objectFit="cover"
                mirror={facingMode !== "environment"}
                zOrder={0}
                style={StyleSheet.absoluteFill}
              />
            ) : null}
            <View style={styles.waitingScrim}>
              <UserAvatar
                src={primaryPeer?.avatar}
                name={primaryPeer?.name || "Caller"}
                size={112}
              />
              <Text style={styles.waitingName}>{primaryPeer?.name || "Calling"}</Text>
              <Text style={styles.waitingStatus}>{statusText}</Text>
            </View>
          </View>
        ) : isVideo && isOneToOneConnected ? (
          /* WhatsApp-style 1-to-1 connected video call */
          swapped && localUrl && videoEnabled && RTCView ? (
            <RTCView
              key={localUrl}
              streamURL={localUrl}
              objectFit="cover"
              mirror={facingMode !== "environment"}
              zOrder={0}
              style={StyleSheet.absoluteFill}
            />
          ) : (
            <View style={StyleSheet.absoluteFill}>
              {renderRemoteTile(primaryRemoteId, primaryRemoteStream)}
            </View>
          )
        ) : isVideo && remoteParticipants.length > 0 ? (
          /* Group video call grid showing every remote participant (live OR ringing) */
          <View style={styles.grid}>
            {remoteParticipants.map((p) => {
              const pid = (p?._id || p)?.toString();
              const stream = remoteStreams[pid];
              if (stream) {
                return renderRemoteTile(pid, stream, true);
              }
              return (
                <View key={`ring-${pid}`} style={styles.tile}>
                  <View style={styles.avatarTile}>
                    <UserAvatar src={p.avatar} name={p.name} size="xl" />
                    <Text style={styles.tileName} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={styles.tileSub}>
                      {invitedSet.has(pid) ? "Ringing..." : "Connecting..."}
                    </Text>
                  </View>
                </View>
              );
            })}
            {localUrl && videoEnabled && RTCView && (
              <View style={styles.tile}>
                <RTCView
                  key={localUrl}
                  streamURL={localUrl}
                  objectFit="cover"
                  mirror={facingMode !== "environment"}
                  zOrder={0}
                  style={StyleSheet.absoluteFill}
                />
                <View style={styles.tileLabel}>
                  <Text style={styles.tileLabelText}>You</Text>
                </View>
              </View>
            )}
          </View>
        ) : (
          /* Voice call view showing caller & participants */
          <View style={styles.voiceCenter}>
            <UserAvatar
              src={primaryPeer?.avatar}
              name={primaryPeer?.name || "User"}
              size={132}
            />
            <Text style={styles.voiceName}>{headerTitle}</Text>
            <Text style={styles.voiceStatus}>{statusText}</Text>
            {remoteParticipants.length > 1 && (
              <Text style={styles.voiceCount}>
                {remoteParticipants.length + 1} participants
              </Text>
            )}
          </View>
        )}

        {/* Tap-to-swap PiP preview (zOrder=1 renders ABOVE background SurfaceView on Android!) */}
        {isVideo && RTCView && isOneToOneConnected && localUrl && (
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => setSwapped((v) => !v)}
            style={styles.pip}
          >
            {swapped && remoteHasVideo ? (
              <RTCView
                key={`pip-${primaryRemoteStream.toURL()}`}
                streamURL={primaryRemoteStream.toURL()}
                objectFit="cover"
                zOrder={1}
                style={StyleSheet.absoluteFill}
              />
            ) : !swapped && videoEnabled ? (
              <RTCView
                key={`pip-${localUrl}`}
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

      {/* Top Overlay Header */}
      <SafeAreaView edges={["top"]} style={styles.topBar}>
        <TouchableOpacity onPress={() => setMinimized(true)} style={styles.topIconBtn}>
          <Ionicons name="chevron-down" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={styles.topCenter}>
          <Text style={styles.topTitle} numberOfLines={1}>
            {headerTitle}
          </Text>
          <View style={styles.topMeta}>
            <Ionicons name="lock-closed" size={10} color="rgba(255,255,255,0.65)" />
            <Text style={styles.topStatus}>{connectionDetail || statusText}</Text>
            {activeCall.status === "connected" && <SignalBars quality={networkQuality} />}
          </View>
        </View>
        <TouchableOpacity
          onPress={() => setParticipantsOpen(true)}
          style={styles.topIconBtn}
        >
          <Ionicons name="people-outline" size={21} color="#FFFFFF" />
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>{Math.max(1, allParticipants.length)}</Text>
          </View>
        </TouchableOpacity>
      </SafeAreaView>

      {/* Bottom Controls Dock */}
      <SafeAreaView edges={["bottom"]} style={styles.controlsWrap}>
        <View style={styles.controlsBar}>
          <TouchableOpacity
            onPress={() => handlers.toggleAudio?.()}
            style={[
              styles.ctrlBtn,
              { backgroundColor: audioEnabled ? "rgba(255,255,255,0.16)" : "#FFFFFF" },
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
              { backgroundColor: videoEnabled ? "rgba(255,255,255,0.16)" : "#FFFFFF" },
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
              style={[styles.ctrlBtn, { backgroundColor: "rgba(255,255,255,0.16)" }]}
            >
              <Ionicons name="camera-reverse-outline" size={22} color="#FFFFFF" />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            onPress={() => setAddOpen(true)}
            style={[styles.ctrlBtn, { backgroundColor: "rgba(255,255,255,0.16)" }]}
          >
            <Ionicons name="person-add-outline" size={20} color="#FFFFFF" />
          </TouchableOpacity>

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

      {/* WhatsApp-style In-Call Participants Sheet */}
      <Modal
        transparent
        visible={participantsOpen}
        animationType="slide"
        onRequestClose={() => setParticipantsOpen(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setParticipantsOpen(false)}
          style={styles.sheetBackdrop}
        >
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>
                In this call ({allParticipants.length})
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setParticipantsOpen(false);
                  setAddOpen(true);
                }}
                style={styles.addRowBtn}
              >
                <Ionicons name="person-add" size={16} color="#FFFFFF" />
                <Text style={styles.addRowText}>Add</Text>
              </TouchableOpacity>
            </View>
            <FlatList
              data={allParticipants}
              keyExtractor={(item) => (item?._id || item).toString()}
              renderItem={({ item }) => {
                const pid = (item?._id || item).toString();
                const isSelf = pid === myId;
                const isHost = pid === hostId;
                const isJoined = isSelf || joinedSet.has(pid) || Boolean(remoteStreams[pid]);
                const pMuted = isSelf
                  ? !audioEnabled
                  : remoteMediaStates[pid]?.audioEnabled === false;

                return (
                  <View style={styles.participantRow}>
                    <UserAvatar src={item.avatar} name={item.name} size="md" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pName} numberOfLines={1}>
                        {isSelf ? `${item.name} (You)` : item.name}
                      </Text>
                      <Text style={styles.pStatus}>
                        {isHost ? "Caller • " : ""}
                        {isJoined ? "Joined" : invitedSet.has(pid) ? "Ringing..." : "Invited"}
                      </Text>
                    </View>
                    {pMuted && (
                      <Ionicons name="mic-off" size={18} color="#f87171" />
                    )}
                  </View>
                );
              }}
            />
          </View>
        </TouchableOpacity>
      </Modal>

      <AddParticipantModal visible={addOpen} onClose={() => setAddOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9985,
    backgroundColor: "#0d0d10",
  },
  stage: {
    ...StyleSheet.absoluteFillObject,
  },
  waitingScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(9,11,16,0.52)",
    alignItems: "center",
    justifyContent: "flex-start",
    paddingTop: 120,
    gap: 10,
  },
  waitingName: {
    color: "#FFFFFF",
    fontSize: 26,
    fontWeight: "700",
    marginTop: 8,
  },
  waitingStatus: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 15,
  },
  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingBottom: 10,
    backgroundColor: "rgba(13,13,16,0.52)",
    zIndex: 25,
  },
  topIconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  countBadge: {
    position: "absolute",
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#0088f8",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  countBadgeText: {
    color: "#FFFFFF",
    fontSize: 9.5,
    fontWeight: "700",
  },
  topCenter: { flex: 1, alignItems: "center" },
  topTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "600" },
  topMeta: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 },
  topStatus: { color: "rgba(255,255,255,0.78)", fontSize: 12.5 },
  signalWrap: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: 12 },
  bar: { width: 3, borderRadius: 1.5 },
  grid: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    paddingTop: 92,
    paddingBottom: 104,
    paddingHorizontal: 4,
    gap: 4,
  },
  tile: {
    flexGrow: 1,
    flexBasis: "48%",
    minHeight: "46%",
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#18181f",
  },
  avatarTile: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  tileName: { color: "#FFFFFF", fontSize: 15, fontWeight: "600", paddingHorizontal: 8 },
  tileSub: { color: "rgba(255,255,255,0.62)", fontSize: 12 },
  tileLabel: {
    position: "absolute",
    left: 8,
    bottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(0,0,0,0.58)",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tileLabelText: { color: "#FFFFFF", fontSize: 11.5, fontWeight: "500" },
  voiceCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  voiceName: { color: "#FFFFFF", fontSize: 24, fontWeight: "700", marginTop: 8 },
  voiceStatus: { color: "rgba(255,255,255,0.7)", fontSize: 14.5 },
  voiceCount: { color: "#60b4ff", fontSize: 13, marginTop: 2 },
  pip: {
    position: "absolute",
    right: 14,
    bottom: 114,
    width: 112,
    height: 158,
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.3)",
    backgroundColor: "#1b1b24",
    zIndex: 30,
  },
  pipFallback: { flex: 1, alignItems: "center", justifyContent: "center" },
  controlsWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 16,
    backgroundColor: "rgba(13,13,16,0.72)",
    zIndex: 25,
  },
  controlsBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-evenly",
  },
  ctrlBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center",
  },
  endBtn: {
    width: 60,
    backgroundColor: "#ea0038",
  },
  miniBar: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 72,
    zIndex: 9985,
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
  miniCount: { color: "rgba(255,255,255,0.65)", fontSize: 11 },
  miniBtn: {
    height: 36,
    minWidth: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "62%",
    backgroundColor: "#18181f",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  sheetTitle: { color: "#FFFFFF", fontSize: 16.5, fontWeight: "700" },
  addRowBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#0088f8",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  addRowText: { color: "#FFFFFF", fontSize: 12.5, fontWeight: "600" },
  participantRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
  },
  pName: { color: "#FFFFFF", fontSize: 15, fontWeight: "500" },
  pStatus: { color: "rgba(255,255,255,0.6)", fontSize: 12, marginTop: 1 },
});
