import { useEffect, useRef, useCallback } from "react";
import { PermissionsAndroid, Platform, Vibration } from "react-native";
import { api } from "../services/api";
import { getSocket, connectSocket } from "../services/socket";
import { consumePendingCallNotification } from "../services/notifications";
import { useAuthStore } from "../store/useAuthStore";
import { useCallStore } from "../store/useCallStore";
import { toast } from "../store/useToastStore";
import {
  isWebRTCAvailable,
  RTCPeerConnection,
  RTCIceCandidate,
  RTCSessionDescription,
  mediaDevices,
  MediaStream,
  getFallbackIceServers,
} from "../lib/webrtcNative";

const RING_TIMEOUT_MS = 45_000;

const VIDEO_PROFILES = {
  good: { maxBitrate: 1_500_000, maxFramerate: 30, scaleResolutionDownBy: 1 },
  fair: { maxBitrate: 600_000, maxFramerate: 24, scaleResolutionDownBy: 1.5 },
  poor: { maxBitrate: 220_000, maxFramerate: 15, scaleResolutionDownBy: 2.2 },
};

function uid(value) {
  if (!value) return "";
  return (value._id || value).toString();
}

function mergeParticipants(existing = [], additions = []) {
  const map = new Map();
  [...existing, ...additions].forEach((p) => {
    const id = uid(p);
    if (!id) return;
    const prev = map.get(id) || {};
    map.set(id, {
      ...prev,
      _id: id,
      name: p.name || prev.name || "Participant",
      avatar: p.avatar || prev.avatar || "",
      email: p.email || prev.email || "",
    });
  });
  return Array.from(map.values());
}

function tuneOpusSdp(sdp = "") {
  if (!sdp) return sdp;
  const lines = sdp.split("\r\n");
  const opusLine = lines.find((l) => /^a=rtpmap:\d+ opus\/48000\/2/i.test(l));
  if (!opusLine) return sdp;

  const pt = opusLine.match(/^a=rtpmap:(\d+)/)?.[1];
  if (!pt) return sdp;

  const opusParams = {
    minptime: "10",
    ptime: "20",
    useinbandfec: "1",
    usedtx: "1",
    stereo: "0",
    "sprop-stereo": "0",
    maxaveragebitrate: "40000",
  };

  const fmtpPrefix = `a=fmtp:${pt} `;
  const fmtpIdx = lines.findIndex((l) => l.startsWith(fmtpPrefix));
  if (fmtpIdx >= 0) {
    const existing = lines[fmtpIdx].slice(fmtpPrefix.length);
    const kv = new Map();
    existing.split(";").forEach((part) => {
      const [k, v] = part.trim().split("=");
      if (k) kv.set(k, v ?? "");
    });
    Object.entries(opusParams).forEach(([k, v]) => kv.set(k, v));
    lines[fmtpIdx] = `${fmtpPrefix}${Array.from(kv.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join(";")}`;
  } else {
    const rtpmapIdx = lines.indexOf(opusLine);
    const paramStr = Object.entries(opusParams)
      .map(([k, v]) => `${k}=${v}`)
      .join(";");
    lines.splice(rtpmapIdx + 1, 0, `${fmtpPrefix}${paramStr}`);
  }

  return lines.join("\r\n");
}

async function applySenderEncodings(pc, quality = "good") {
  const profile = VIDEO_PROFILES[quality] || VIDEO_PROFILES.good;
  const senders = pc.getSenders?.() || [];

  for (const sender of senders) {
    if (!sender.track || !sender.getParameters || !sender.setParameters) continue;
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      if (sender.track.kind === "audio") {
        params.encodings[0].maxBitrate = 48_000;
      } else if (sender.track.kind === "video") {
        params.encodings[0].maxBitrate = profile.maxBitrate;
        params.encodings[0].maxFramerate = profile.maxFramerate;
        params.encodings[0].scaleResolutionDownBy = profile.scaleResolutionDownBy;
      }
      await sender.setParameters(params);
    } catch {
      // Ignore optional encoding fields unsupported on platform
    }
  }
}

async function requestMediaPermissions(callType) {
  if (Platform.OS !== "android") return true;
  const perms = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];
  if (callType === "video") {
    perms.push(PermissionsAndroid.PERMISSIONS.CAMERA);
  }
  const results = await PermissionsAndroid.requestMultiple(perms);
  return Object.values(results).every((r) => r === PermissionsAndroid.RESULTS.GRANTED);
}

/**
 * React Native WebRTC calling hook (1-to-1 and mesh group calls).
 * - Safely degrades inside Expo Go (when react-native-webrtc native module is absent).
 * - Re-binds Socket.IO signaling on reconnect/token change.
 * - Merges Unified Plan tracks safely so remote video renders reliably on Android & iOS.
 */
export function useWebRTC() {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  const myId = uid(user?._id);

  const peerConnectionsRef = useRef({});
  const remoteTracksRef = useRef({}); // { [peerId]: MediaStreamTrack[] }
  const pendingCandidatesRef = useRef({});
  const disconnectTimersRef = useRef({});
  const ringTimeoutRef = useRef(null);
  const prevNetStatsRef = useRef({});
  const statsIntervalRef = useRef(null);
  const currentQualityRef = useRef("good");
  const iceServersRef = useRef(getFallbackIceServers());
  const localStreamRef = useRef(null);

  const stopVibration = useCallback(() => {
    try {
      Vibration.cancel();
    } catch {
      // ignore
    }
  }, []);

  const clearRingTimeout = useCallback(() => {
    if (ringTimeoutRef.current) {
      clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
  }, []);

  const loadIceServers = useCallback(async () => {
    try {
      const { data } = await api.get("/calls/ice-servers");
      if (Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
        iceServersRef.current = data.iceServers;
      }
    } catch {
      iceServersRef.current = getFallbackIceServers();
    }
    return iceServersRef.current;
  }, []);

  const stopStatsMonitor = useCallback(() => {
    if (statsIntervalRef.current) {
      clearInterval(statsIntervalRef.current);
      statsIntervalRef.current = null;
    }
    prevNetStatsRef.current = {};
    currentQualityRef.current = "good";
  }, []);

  const startStatsMonitor = useCallback(() => {
    if (statsIntervalRef.current) return;
    statsIntervalRef.current = setInterval(async () => {
      const entries = Object.entries(peerConnectionsRef.current);
      if (entries.length === 0) return;

      let worstQuality = "good";
      for (const [peerId, pc] of entries) {
        if (pc.connectionState !== "connected" && pc.iceConnectionState !== "connected") continue;
        try {
          const stats = await pc.getStats();
          let rttMs = 0;
          let lost = 0;
          let received = 0;
          stats.forEach((report) => {
            if (
              report.type === "candidate-pair" &&
              report.state === "succeeded" &&
              report.nominated &&
              typeof report.currentRoundTripTime === "number"
            ) {
              rttMs = report.currentRoundTripTime * 1000;
            }
            if (
              report.type === "inbound-rtp" &&
              (report.kind === "audio" || report.kind === "video")
            ) {
              lost += report.packetsLost || 0;
              received += report.packetsReceived || 0;
            }
          });

          const prev = prevNetStatsRef.current[peerId];
          let lossPct = 0;
          if (prev) {
            const dLost = Math.max(0, lost - prev.lost);
            const dRecv = Math.max(0, received - prev.received);
            const total = dLost + dRecv;
            if (total > 0) lossPct = (dLost / total) * 100;
          }
          prevNetStatsRef.current[peerId] = { lost, received };

          let q = "good";
          if (rttMs > 320 || lossPct > 6) q = "poor";
          else if (rttMs > 160 || lossPct > 2) q = "fair";

          if (q === "poor" || (q === "fair" && worstQuality === "good")) {
            worstQuality = q;
          }
        } catch {
          // ignore transient stats errors
        }
      }

      if (worstQuality !== currentQualityRef.current) {
        currentQualityRef.current = worstQuality;
        useCallStore.getState().setNetworkQuality(worstQuality);
        Object.values(peerConnectionsRef.current).forEach((pc) => {
          applySenderEncodings(pc, worstQuality);
        });
      }
    }, 3000);
  }, []);

  const cleanupMediaAndPeers = useCallback(() => {
    stopVibration();
    clearRingTimeout();
    stopStatsMonitor();
    Object.values(disconnectTimersRef.current).forEach((t) => clearTimeout(t));
    disconnectTimersRef.current = {};

    Object.values(peerConnectionsRef.current).forEach((pc) => {
      try {
        pc.ontrack = null;
        pc.onicecandidate = null;
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
        pc.close();
      } catch {
        // ignore close errors
      }
    });
    peerConnectionsRef.current = {};
    remoteTracksRef.current = {};
    pendingCandidatesRef.current = {};

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      localStreamRef.current = null;
    }

    useCallStore.getState().resetCallState();
    useCallStore.getState().fetchCallLogs();
  }, [stopVibration, clearRingTimeout, stopStatsMonitor]);

  const getLocalMedia = useCallback(async ({ callType, facingMode = "user" }) => {
    if (!mediaDevices) {
      throw new Error("WebRTC media devices unavailable.");
    }
    const granted = await requestMediaPermissions(callType);
    if (!granted) {
      throw new Error("Microphone/camera permission denied.");
    }

    const stream = await mediaDevices.getUserMedia({
      audio: true,
      video:
        callType === "video"
          ? {
              facingMode,
              width: { ideal: 1280, max: 1280 },
              height: { ideal: 720, max: 720 },
              frameRate: { ideal: 30, max: 30 },
            }
          : false,
    });

    stream.getAudioTracks().forEach((t) => {
      t.enabled = true;
    });
    stream.getVideoTracks().forEach((t) => {
      t.enabled = true;
    });
    localStreamRef.current = stream;
    useCallStore.getState().setLocalStream(stream);
    return stream;
  }, []);

  const markPeerConnected = useCallback(
    (peerId) => {
      if (disconnectTimersRef.current[peerId]) {
        clearTimeout(disconnectTimersRef.current[peerId]);
        delete disconnectTimersRef.current[peerId];
      }
      stopVibration();
      clearRingTimeout();
      startStatsMonitor();
      const active = useCallStore.getState().activeCall;
      if (active && active.status !== "connected") {
        useCallStore.getState().updateActiveCall({
          status: "connected",
          connectedAt: active.connectedAt || Date.now(),
        });
      }
    },
    [stopVibration, clearRingTimeout, startStatsMonitor]
  );

  const createPeerConnection = useCallback(
    (peerIdRaw, callId) => {
      const peerId = uid(peerIdRaw);
      if (peerConnectionsRef.current[peerId]) {
        return peerConnectionsRef.current[peerId];
      }

      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current,
        bundlePolicy: "max-bundle",
        rtcpMuxPolicy: "require",
        iceCandidatePoolSize: 4,
      });
      peerConnectionsRef.current[peerId] = pc;

      const stream = localStreamRef.current;
      if (stream) {
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
      }

      pc.ontrack = (event) => {
        const nativeStream = event.streams?.[0] || null;
        if (nativeStream) {
          // Reuse react-native-webrtc's native-backed remote MediaStream directly
          // so we don't leak detached streams or churn RTCView streamURLs.
          if (event.track && !nativeStream.getTrackById?.(event.track.id)) {
            nativeStream._tracks?.push(event.track);
          }
          useCallStore.getState().setRemoteStream(peerId, nativeStream);
          return;
        }

        // Fallback when event.streams is empty (track-only ontrack)
        if (event.track) {
          const existing = remoteTracksRef.current[peerId] || [];
          if (!existing.some((t) => t.id === event.track.id)) {
            remoteTracksRef.current[peerId] = [...existing, event.track];
          }
          if (MediaStream) {
            const fallbackStream = new MediaStream(remoteTracksRef.current[peerId]);
            useCallStore.getState().setRemoteStream(peerId, fallbackStream);
          }
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          getSocket()?.emit("webrtc:ice-candidate", {
            callId,
            targetUserId: peerId,
            candidate: event.candidate,
          });
        }
      };

      const handleState = (state) => {
        if (state === "checking" || state === "new") {
          useCallStore.getState().setConnectionDetail("Connecting...");
        } else if (state === "connected" || state === "completed") {
          useCallStore.getState().setConnectionDetail("");
          markPeerConnected(peerId);
          applySenderEncodings(pc, currentQualityRef.current);
        } else if (state === "disconnected") {
          useCallStore.getState().setConnectionDetail("Reconnecting...");
          if (!disconnectTimersRef.current[peerId]) {
            disconnectTimersRef.current[peerId] = setTimeout(() => {
              delete disconnectTimersRef.current[peerId];
              const cs = pc.connectionState || pc.iceConnectionState;
              if (cs === "disconnected" || cs === "failed") {
                pc.restartIce?.();
              }
            }, 4000);
          }
        } else if (state === "failed") {
          useCallStore
            .getState()
            .setConnectionDetail("Connection failed (TURN server may be needed)");
          pc.restartIce?.();
        }
      };

      pc.onconnectionstatechange = () => handleState(pc.connectionState);
      pc.oniceconnectionstatechange = () => handleState(pc.iceConnectionState);

      return pc;
    },
    [markPeerConnected]
  );

  const flushPendingCandidates = useCallback(async (peerIdRaw, pc) => {
    const peerId = uid(peerIdRaw);
    const queued = pendingCandidatesRef.current[peerId];
    if (!queued || queued.length === 0) return;
    pendingCandidatesRef.current[peerId] = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale candidate
      }
    }
  }, []);

  const createAndSendOffer = useCallback(
    async (peerIdRaw, callId) => {
      const peerId = uid(peerIdRaw);
      try {
        const pc = createPeerConnection(peerId, callId);
        const callType = useCallStore.getState().activeCall?.callType || "voice";
        const rawOffer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: callType === "video",
        });

        try {
          await pc.setLocalDescription({
            type: rawOffer.type,
            sdp: tuneOpusSdp(rawOffer.sdp),
          });
        } catch {
          await pc.setLocalDescription(rawOffer);
        }

        getSocket()?.emit("webrtc:offer", {
          callId,
          targetUserId: peerId,
          offer: pc.localDescription,
        });
      } catch (err) {
        console.warn("[WebRTC] createAndSendOffer error:", err?.message || err);
      }
    },
    [createPeerConnection]
  );

  const ensureWebRTCLinked = useCallback(() => {
    if (!isWebRTCAvailable) {
      toast.info(
        "Live voice/video calling needs the Orvix native build (EAS preview APK) — Expo Go doesn't include WebRTC."
      );
      return false;
    }
    return true;
  }, []);

  const startCall = useCallback(
    async ({ targetUsers, conversationId, callType = "voice", isGroupCall = false }) => {
      if (!ensureWebRTCLinked()) return;

      const socket = getSocket();
      if (!socket?.connected) {
        toast.error("Not connected to server. Please wait and try again.");
        return;
      }
      if (useCallStore.getState().activeCall) {
        toast.info("You are already in a call.");
        return;
      }

      try {
        await loadIceServers();
        useCallStore.getState().setControlState({ facingMode: "user" });
        await getLocalMedia({ callType, facingMode: "user" });
      } catch (err) {
        toast.error(err.message || "Could not access microphone/camera.");
        return;
      }

      const targets = mergeParticipants([], targetUsers || []).filter((u) => u._id !== myId);
      if (targets.length === 0) {
        cleanupMediaAndPeers();
        return;
      }

      const meObj = user
        ? { _id: myId, name: user.name, avatar: user.avatar || "", email: user.email || "" }
        : null;

      socket.emit(
        "call:initiate",
        {
          targetUserIds: targets.map((t) => t._id),
          conversationId,
          callType,
          isGroupCall: Boolean(isGroupCall || targets.length > 1),
        },
        (res) => {
          if (res?.error) {
            toast.error(res.error);
            cleanupMediaAndPeers();
            return;
          }

          const allParticipants = mergeParticipants(
            res.participants || [],
            meObj ? [meObj, ...targets] : targets
          );

          useCallStore.getState().setActiveCall({
            callId: res.callId,
            conversationId,
            callType,
            isGroupCall: Boolean(isGroupCall || targets.length > 1),
            direction: "outgoing",
            status: "ringing",
            caller: meObj,
            remoteUser: targets[0],
            participants: allParticipants,
            joinedIds: meObj ? [myId] : [],
            invitedIds: targets.map((t) => t._id),
            startedAt: Date.now(),
            connectedAt: null,
          });
          useCallStore.getState().setControlState({
            audioEnabled: true,
            videoEnabled: callType === "video",
          });

          clearRingTimeout();
          ringTimeoutRef.current = setTimeout(() => {
            const active = useCallStore.getState().activeCall;
            if (active?.callId === res.callId && active.status !== "connected") {
              toast.info("No answer.");
              getSocket()?.emit("call:end", { callId: res.callId, status: "missed" });
              cleanupMediaAndPeers();
            }
          }, RING_TIMEOUT_MS);
        }
      );
    },
    [
      user,
      myId,
      ensureWebRTCLinked,
      loadIceServers,
      getLocalMedia,
      cleanupMediaAndPeers,
      clearRingTimeout,
    ]
  );

  const acceptCall = useCallback(async () => {
    const incoming = useCallStore.getState().incomingCall;
    if (!incoming) return;
    stopVibration();

    if (!ensureWebRTCLinked()) {
      getSocket()?.emit("call:decline", { callId: incoming.callId, reason: "declined" });
      useCallStore.getState().setIncomingCall(null);
      return;
    }

    try {
      await loadIceServers();
      useCallStore.getState().setControlState({ facingMode: "user" });
      await getLocalMedia({ callType: incoming.callType, facingMode: "user" });
    } catch {
      toast.error("Could not access microphone/camera.");
      getSocket()?.emit("call:decline", { callId: incoming.callId, reason: "declined" });
      useCallStore.getState().setIncomingCall(null);
      return;
    }

    const callerObj = {
      _id: uid(incoming.caller),
      name: incoming.caller?.name || "Caller",
      avatar: incoming.caller?.avatar || "",
      email: incoming.caller?.email || "",
    };

    const meObj = user
      ? { _id: myId, name: user.name, avatar: user.avatar || "", email: user.email || "" }
      : null;

    const allParticipants = mergeParticipants(
      incoming.participants || [],
      meObj ? [callerObj, meObj] : [callerObj]
    );

    const joinedIds = Array.from(
      new Set([...(incoming.joinedIds || [callerObj._id]).map(uid), myId].filter(Boolean))
    );
    const invitedIds = (incoming.invitedIds || [])
      .map(uid)
      .filter((id) => id && !joinedIds.includes(id));

    useCallStore.getState().setActiveCall({
      callId: incoming.callId,
      conversationId: incoming.conversationId,
      callType: incoming.callType,
      isGroupCall: Boolean(incoming.isGroupCall),
      direction: "incoming",
      status: "connected",
      caller: callerObj,
      remoteUser: callerObj,
      participants: allParticipants,
      joinedIds,
      invitedIds,
      startedAt: Date.now(),
      connectedAt: Date.now(),
    });
    useCallStore.getState().setIncomingCall(null);
    useCallStore.getState().setControlState({
      audioEnabled: true,
      videoEnabled: incoming.callType === "video",
    });

    getSocket()?.emit("call:accept", { callId: incoming.callId });
  }, [user, myId, stopVibration, ensureWebRTCLinked, loadIceServers, getLocalMedia]);

  const declineCall = useCallback(() => {
    const incoming = useCallStore.getState().incomingCall;
    stopVibration();
    if (incoming) {
      getSocket()?.emit("call:decline", { callId: incoming.callId, reason: "declined" });
      useCallStore.getState().setIncomingCall(null);
      useCallStore.getState().fetchCallLogs();
    }
  }, [stopVibration]);

  const endCall = useCallback(() => {
    const active = useCallStore.getState().activeCall;
    if (active?.callId) {
      getSocket()?.emit("call:end", {
        callId: active.callId,
        status: active.status === "connected" ? "answered" : "cancelled",
      });
    }
    cleanupMediaAndPeers();
  }, [cleanupMediaAndPeers]);

  const toggleAudio = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !useCallStore.getState().audioEnabled;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    useCallStore.getState().setControlState({ audioEnabled: next });

    const active = useCallStore.getState().activeCall;
    if (active) {
      getSocket()?.emit("call:media-state", {
        callId: active.callId,
        audioEnabled: next,
        videoEnabled: useCallStore.getState().videoEnabled,
        screenSharing: false,
      });
    }
  }, []);

  const toggleVideo = useCallback(async () => {
    const active = useCallStore.getState().activeCall;
    const stream = localStreamRef.current;
    if (!stream || !active) return;

    const currentVideoTrack = stream.getVideoTracks()[0];
    const next = !useCallStore.getState().videoEnabled;

    if (currentVideoTrack) {
      currentVideoTrack.enabled = next;
    } else if (next && mediaDevices) {
      try {
        const granted = await requestMediaPermissions("video");
        if (!granted) {
          toast.error("Camera permission denied.");
          return;
        }
        const camStream = await mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 1280, max: 1280 },
            height: { ideal: 720, max: 720 },
          },
        });
        const newTrack = camStream.getVideoTracks()[0];
        stream.addTrack(newTrack);
        useCallStore.getState().updateActiveCall({ callType: "video" });
        useCallStore.getState().setLocalStream(
          MediaStream ? new MediaStream(stream.getTracks()) : stream
        );

        // Add track to every peer connection AND renegotiate SDP so remote sees video!
        const entries = Object.entries(peerConnectionsRef.current);
        for (const [peerId, pc] of entries) {
          pc.addTrack(newTrack, stream);
          await createAndSendOffer(peerId, active.callId);
        }
      } catch {
        toast.error("Camera unavailable.");
        return;
      }
    }

    useCallStore.getState().setControlState({ videoEnabled: next });
    getSocket()?.emit("call:media-state", {
      callId: active.callId,
      audioEnabled: useCallStore.getState().audioEnabled,
      videoEnabled: next,
      screenSharing: false,
    });
  }, [createAndSendOffer]);

  const switchCamera = useCallback(() => {
    const videoTrack = localStreamRef.current?.getVideoTracks()[0];
    if (!videoTrack) return;
    try {
      if (typeof videoTrack._switchCamera === "function") {
        videoTrack._switchCamera();
      }
      const nextFacing =
        useCallStore.getState().facingMode === "user" ? "environment" : "user";
      useCallStore.getState().setControlState({ facingMode: nextFacing });
    } catch {
      toast.error("Could not switch camera.");
    }
  }, []);

  const addParticipant = useCallback((targetUser) => {
    const active = useCallStore.getState().activeCall;
    const targetId = uid(targetUser);
    if (!active || !targetId) return;

    getSocket()?.emit("call:add-participant", {
      callId: active.callId,
      targetUserId: targetId,
    });
    useCallStore.getState().updateActiveCall({
      isGroupCall: true,
      participants: mergeParticipants(active.participants, [targetUser]),
      invitedIds: Array.from(new Set([...(active.invitedIds || []), targetId])),
    });
    toast.success(`Calling ${targetUser.name}...`);
  }, []);

  useEffect(() => {
    useCallStore.getState().registerHandlers({
      startCall,
      acceptCall,
      declineCall,
      endCall,
      toggleAudio,
      toggleVideo,
      switchCamera,
      addParticipant,
    });
  }, [
    startCall,
    acceptCall,
    declineCall,
    endCall,
    toggleAudio,
    toggleVideo,
    switchCamera,
    addParticipant,
  ]);

  // Re-bind signaling listeners whenever user or auth token changes (and connect socket if needed)
  useEffect(() => {
    if (!user || !token) return;
    const socket = getSocket() || connectSocket(token);
    if (!socket) return;

    const checkPendingNotificationCall = () => {
      const pending = consumePendingCallNotification();
      if (!pending?.callId) return;
      socket.emit("call:get-active", { callId: pending.callId }, (res) => {
        if (res?.active && res.call) {
          useCallStore.getState().setIncomingCall(res.call);
          if (pending.autoAccept) {
            setTimeout(() => {
              useCallStore.getState().handlers.acceptCall?.();
            }, 200);
          }
        } else {
          useCallStore.getState().setIncomingCall(null);
          toast.info("Call already ended.");
        }
      });
    };

    const onIncoming = (payload) => {
      if (useCallStore.getState().activeCall) {
        socket.emit("call:decline", { callId: payload.callId, reason: "busy" });
        return;
      }
      useCallStore.getState().setIncomingCall(payload);
      try {
        Vibration.vibrate([0, 600, 350, 600, 350, 600], true);
      } catch {
        // ignore
      }
    };

    const onAccepted = async ({
      callId,
      userId: peerIdRaw,
      user: peerInfo,
      participants,
      joinedIds,
      invitedIds,
    }) => {
      stopVibration();
      clearRingTimeout();
      const active = useCallStore.getState().activeCall;
      if (!active || active.callId !== callId) return;

      const peerId = uid(peerIdRaw);
      useCallStore.getState().updateActiveCall({
        status: "connected",
        connectedAt: active.connectedAt || Date.now(),
        participants: mergeParticipants(
          participants || active.participants,
          peerInfo ? [peerInfo] : []
        ),
        joinedIds: Array.from(
          new Set([...(joinedIds || active.joinedIds || []).map(uid), peerId].filter(Boolean))
        ),
        invitedIds: (invitedIds || active.invitedIds || [])
          .map(uid)
          .filter((id) => id && id !== peerId),
      });

      if (isWebRTCAvailable && peerId && peerId !== myId) {
        await createAndSendOffer(peerId, callId);
      }
    };

    const onParticipants = ({ callId, participants, joinedIds, invitedIds }) => {
      const active = useCallStore.getState().activeCall;
      if (!active || active.callId !== callId) return;
      useCallStore.getState().updateActiveCall({
        participants: mergeParticipants(active.participants, participants || []),
        joinedIds: joinedIds ? joinedIds.map(uid) : active.joinedIds,
        invitedIds: invitedIds ? invitedIds.map(uid) : active.invitedIds,
      });
    };

    const onParticipantInvited = ({
      callId,
      targetUserId,
      user: invitedUser,
      participants,
      joinedIds,
      invitedIds,
    }) => {
      const active = useCallStore.getState().activeCall;
      if (!active || active.callId !== callId) return;
      useCallStore.getState().updateActiveCall({
        isGroupCall: true,
        participants: mergeParticipants(
          participants || active.participants,
          invitedUser ? [invitedUser] : []
        ),
        joinedIds: joinedIds ? joinedIds.map(uid) : active.joinedIds,
        invitedIds: invitedIds
          ? invitedIds.map(uid)
          : Array.from(new Set([...(active.invitedIds || []), uid(targetUserId)])),
      });
    };

    const onUserDeclined = ({ callId, userId: peerIdRaw }) => {
      const active = useCallStore.getState().activeCall;
      if (!active || active.callId !== callId) return;
      const peerId = uid(peerIdRaw);
      const userObj = (active.participants || []).find((p) => uid(p) === peerId);
      if (userObj) toast.info(`${userObj.name} declined.`);
      useCallStore.getState().updateActiveCall({
        invitedIds: (active.invitedIds || []).filter((id) => uid(id) !== peerId),
      });
    };

    const onOffer = async ({ callId, fromUserId, fromUser, offer }) => {
      if (!isWebRTCAvailable) return;
      const peerId = uid(fromUserId);
      try {
        const pc = createPeerConnection(peerId, callId);
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        await flushPendingCandidates(peerId, pc);
        const rawAnswer = await pc.createAnswer();

        try {
          await pc.setLocalDescription({
            type: rawAnswer.type,
            sdp: tuneOpusSdp(rawAnswer.sdp),
          });
        } catch {
          await pc.setLocalDescription(rawAnswer);
        }

        socket.emit("webrtc:answer", {
          callId,
          targetUserId: peerId,
          answer: pc.localDescription,
        });

        const active = useCallStore.getState().activeCall;
        if (active && fromUser) {
          useCallStore.getState().updateActiveCall({
            participants: mergeParticipants(active.participants, [fromUser]),
            joinedIds: Array.from(new Set([...(active.joinedIds || []), peerId])),
          });
        }
      } catch (err) {
        console.warn("[WebRTC] onOffer error:", err?.message || err);
      }
    };

    const onAnswer = async ({ fromUserId, answer }) => {
      const peerId = uid(fromUserId);
      const pc = peerConnectionsRef.current[peerId];
      if (!pc) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        await flushPendingCandidates(peerId, pc);
      } catch (err) {
        console.warn("[WebRTC] onAnswer error:", err?.message || err);
      }
    };

    const onIceCandidate = async ({ fromUserId, candidate }) => {
      const peerId = uid(fromUserId);
      const pc = peerConnectionsRef.current[peerId];
      if (pc && pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // ignore stale candidate
        }
      } else {
        if (!pendingCandidatesRef.current[peerId]) {
          pendingCandidatesRef.current[peerId] = [];
        }
        pendingCandidatesRef.current[peerId].push(candidate);
      }
    };

    const onDeclined = ({ reason }) => {
      toast.info(reason === "busy" ? "User is busy on another call." : "Call declined.");
      cleanupMediaAndPeers();
    };

    const onEnded = ({ reason }) => {
      if (reason === "disconnected") toast.info("Call disconnected.");
      cleanupMediaAndPeers();
    };

    const onUserLeft = ({ callId, userId: peerIdRaw }) => {
      const peerId = uid(peerIdRaw);
      const pc = peerConnectionsRef.current[peerId];
      if (pc) {
        try {
          pc.close();
        } catch {
          // ignore
        }
        delete peerConnectionsRef.current[peerId];
      }
      delete remoteTracksRef.current[peerId];
      useCallStore.getState().removeRemoteStream(peerId);

      const active = useCallStore.getState().activeCall;
      if (active && active.callId === callId) {
        useCallStore.getState().updateActiveCall({
          joinedIds: (active.joinedIds || []).filter((id) => uid(id) !== peerId),
          invitedIds: (active.invitedIds || []).filter((id) => uid(id) !== peerId),
        });
      }
    };

    const onMediaState = ({ userId: peerId, audioEnabled, videoEnabled, screenSharing }) => {
      useCallStore.getState().setRemoteMediaState(uid(peerId), {
        audioEnabled,
        videoEnabled,
        screenSharing,
      });
    };

    socket.on("connect", checkPendingNotificationCall);
    socket.on("call:incoming", onIncoming);
    socket.on("call:accepted", onAccepted);
    socket.on("call:participants", onParticipants);
    socket.on("call:participant-invited", onParticipantInvited);
    socket.on("call:user-declined", onUserDeclined);
    socket.on("webrtc:offer", onOffer);
    socket.on("webrtc:answer", onAnswer);
    socket.on("webrtc:ice-candidate", onIceCandidate);
    socket.on("call:declined", onDeclined);
    socket.on("call:ended", onEnded);
    socket.on("call:user-left", onUserLeft);
    socket.on("call:media-state", onMediaState);

    if (socket.connected) {
      checkPendingNotificationCall();
    }

    return () => {
      stopVibration();
      socket.off("connect", checkPendingNotificationCall);
      socket.off("call:incoming", onIncoming);
      socket.off("call:accepted", onAccepted);
      socket.off("call:participants", onParticipants);
      socket.off("call:participant-invited", onParticipantInvited);
      socket.off("call:user-declined", onUserDeclined);
      socket.off("webrtc:offer", onOffer);
      socket.off("webrtc:answer", onAnswer);
      socket.off("webrtc:ice-candidate", onIceCandidate);
      socket.off("call:declined", onDeclined);
      socket.off("call:ended", onEnded);
      socket.off("call:user-left", onUserLeft);
      socket.off("call:media-state", onMediaState);
    };
  }, [
    user?._id,
    token,
    myId,
    stopVibration,
    clearRingTimeout,
    createAndSendOffer,
    createPeerConnection,
    flushPendingCandidates,
    cleanupMediaAndPeers,
  ]);
}
