import { useEffect, useRef, useCallback } from "react";
import { PermissionsAndroid, Platform } from "react-native";
import { api } from "../services/api";
import { getSocket } from "../services/socket";
import { useAuthStore } from "../store/useAuthStore";
import { useCallStore } from "../store/useCallStore";
import { toast } from "../store/useToastStore";
import {
  isWebRTCAvailable,
  RTCPeerConnection,
  RTCIceCandidate,
  RTCSessionDescription,
  mediaDevices,
  getFallbackIceServers,
} from "../lib/webrtcNative";

const VIDEO_PROFILES = {
  good: { maxBitrate: 1_500_000, maxFramerate: 30, scaleResolutionDownBy: 1 },
  fair: { maxBitrate: 600_000, maxFramerate: 24, scaleResolutionDownBy: 1.5 },
  poor: { maxBitrate: 220_000, maxFramerate: 15, scaleResolutionDownBy: 2.2 },
};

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
 * Full React Native WebRTC calling hook (1-to-1 and mesh group calls).
 * Matches all backend Socket.IO signaling events in backend/src/socket/callHandlers.js.
 * Gracefully degrades inside Expo Go where react-native-webrtc is not linked.
 */
export function useWebRTC() {
  const user = useAuthStore((s) => s.user);
  const peerConnectionsRef = useRef({});
  const pendingCandidatesRef = useRef({});
  const disconnectTimersRef = useRef({});
  const prevNetStatsRef = useRef({});
  const statsIntervalRef = useRef(null);
  const currentQualityRef = useRef("good");
  const iceServersRef = useRef(getFallbackIceServers());
  const localStreamRef = useRef(null);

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
        if (pc.connectionState !== "connected") continue;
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
    stopStatsMonitor();
    Object.values(disconnectTimersRef.current).forEach((t) => clearTimeout(t));
    disconnectTimersRef.current = {};

    Object.values(peerConnectionsRef.current).forEach((pc) => {
      try {
        pc.ontrack = null;
        pc.onicecandidate = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {
        // ignore close errors
      }
    });
    peerConnectionsRef.current = {};
    pendingCandidatesRef.current = {};

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }

    useCallStore.getState().resetCallState();
    useCallStore.getState().fetchCallLogs();
  }, [stopStatsMonitor]);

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

    stream.getAudioTracks().forEach((t) => (t.enabled = true));
    stream.getVideoTracks().forEach((t) => (t.enabled = true));
    localStreamRef.current = stream;
    useCallStore.getState().setLocalStream(stream);
    return stream;
  }, []);

  const createPeerConnection = useCallback(
    (peerId, callId) => {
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

      applySenderEncodings(pc, currentQualityRef.current);

      pc.ontrack = (event) => {
        const [remoteStream] = event.streams || [];
        if (remoteStream) {
          useCallStore.getState().setRemoteStream(peerId, remoteStream);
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

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") {
          if (disconnectTimersRef.current[peerId]) {
            clearTimeout(disconnectTimersRef.current[peerId]);
            delete disconnectTimersRef.current[peerId];
          }
          startStatsMonitor();
          applySenderEncodings(pc, currentQualityRef.current);
          const active = useCallStore.getState().activeCall;
          if (active && active.status !== "connected") {
            useCallStore.getState().updateActiveCall({
              status: "connected",
              connectedAt: Date.now(),
            });
          }
        } else if (pc.connectionState === "disconnected") {
          if (!disconnectTimersRef.current[peerId]) {
            disconnectTimersRef.current[peerId] = setTimeout(() => {
              delete disconnectTimersRef.current[peerId];
              if (
                pc.connectionState === "disconnected" ||
                pc.connectionState === "failed"
              ) {
                pc.restartIce?.();
              }
            }, 4000);
          }
        } else if (pc.connectionState === "failed") {
          pc.restartIce?.();
        }
      };

      return pc;
    },
    [startStatsMonitor]
  );

  const flushPendingCandidates = useCallback(async (peerId, pc) => {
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
    async (peerId, callId) => {
      const pc = createPeerConnection(peerId, callId);
      const rawOffer = await pc.createOffer();
      const tunedOffer = {
        type: rawOffer.type,
        sdp: tuneOpusSdp(rawOffer.sdp),
      };
      await pc.setLocalDescription(tunedOffer);
      getSocket()?.emit("webrtc:offer", {
        callId,
        targetUserId: peerId,
        offer: pc.localDescription,
      });
    },
    [createPeerConnection]
  );

  const ensureWebRTCLinked = useCallback(() => {
    if (!isWebRTCAvailable) {
      toast.info(
        "Live voice/video calling needs the Orvix native dev build (EAS Build) — Expo Go doesn't include WebRTC."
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

      const targets = (targetUsers || []).filter((u) => u && u._id !== user?._id);
      if (targets.length === 0) {
        cleanupMediaAndPeers();
        return;
      }

      socket.emit(
        "call:initiate",
        {
          targetUserIds: targets.map((t) => t._id),
          conversationId,
          callType,
          isGroupCall: isGroupCall || targets.length > 1,
        },
        (res) => {
          if (res?.error) {
            toast.error(res.error);
            cleanupMediaAndPeers();
            return;
          }
          useCallStore.getState().setActiveCall({
            callId: res.callId,
            conversationId,
            callType,
            isGroupCall: isGroupCall || targets.length > 1,
            direction: "outgoing",
            status: "ringing",
            remoteUser: targets[0],
            participants: targets,
            startedAt: Date.now(),
            connectedAt: null,
          });
          useCallStore.getState().setControlState({
            audioEnabled: true,
            videoEnabled: callType === "video",
          });
        }
      );
    },
    [user?._id, ensureWebRTCLinked, loadIceServers, getLocalMedia, cleanupMediaAndPeers]
  );

  const acceptCall = useCallback(async () => {
    const incoming = useCallStore.getState().incomingCall;
    if (!incoming) return;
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

    useCallStore.getState().setActiveCall({
      callId: incoming.callId,
      conversationId: incoming.conversationId,
      callType: incoming.callType,
      isGroupCall: incoming.isGroupCall,
      direction: "incoming",
      status: "connected",
      remoteUser: incoming.caller,
      participants: incoming.participants || [incoming.caller],
      startedAt: Date.now(),
      connectedAt: Date.now(),
    });
    useCallStore.getState().setIncomingCall(null);
    useCallStore.getState().setControlState({
      audioEnabled: true,
      videoEnabled: incoming.callType === "video",
    });

    getSocket()?.emit("call:accept", { callId: incoming.callId });
  }, [ensureWebRTCLinked, loadIceServers, getLocalMedia]);

  const declineCall = useCallback(() => {
    const incoming = useCallStore.getState().incomingCall;
    if (incoming) {
      getSocket()?.emit("call:decline", { callId: incoming.callId, reason: "declined" });
      useCallStore.getState().setIncomingCall(null);
      useCallStore.getState().fetchCallLogs();
    }
  }, []);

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
          video: { facingMode: "user" },
        });
        const newTrack = camStream.getVideoTracks()[0];
        stream.addTrack(newTrack);
        Object.values(peerConnectionsRef.current).forEach((pc) => {
          pc.addTrack(newTrack, stream);
        });
        useCallStore.getState().updateActiveCall({ callType: "video" });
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
  }, []);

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
    if (!active || !targetUser?._id) return;
    getSocket()?.emit("call:add-participant", {
      callId: active.callId,
      targetUserId: targetUser._id,
    });
    useCallStore.getState().updateActiveCall({
      isGroupCall: true,
      participants: [...(active.participants || []), targetUser],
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

  useEffect(() => {
    if (!user) return;
    const socket = getSocket();
    if (!socket) return;

    const onIncoming = (payload) => {
      if (useCallStore.getState().activeCall) {
        socket.emit("call:decline", { callId: payload.callId, reason: "busy" });
        return;
      }
      useCallStore.getState().setIncomingCall(payload);
    };

    const onAccepted = async ({ callId, userId: peerId, user: peerInfo }) => {
      if (!isWebRTCAvailable) return;
      const active = useCallStore.getState().activeCall;
      if (!active || active.callId !== callId) return;

      const exists = (active.participants || []).some((p) => p._id === peerId);
      useCallStore.getState().updateActiveCall({
        status: "connected",
        connectedAt: active.connectedAt || Date.now(),
        participants: exists
          ? active.participants
          : [...(active.participants || []), peerInfo],
      });

      await createAndSendOffer(peerId, callId);
    };

    const onOffer = async ({ callId, fromUserId, fromUser, offer }) => {
      if (!isWebRTCAvailable) return;
      const pc = createPeerConnection(fromUserId, callId);
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      await flushPendingCandidates(fromUserId, pc);
      const rawAnswer = await pc.createAnswer();
      const tunedAnswer = {
        type: rawAnswer.type,
        sdp: tuneOpusSdp(rawAnswer.sdp),
      };
      await pc.setLocalDescription(tunedAnswer);
      socket.emit("webrtc:answer", {
        callId,
        targetUserId: fromUserId,
        answer: pc.localDescription,
      });

      const active = useCallStore.getState().activeCall;
      if (active && fromUser && !active.participants?.some((p) => p._id === fromUserId)) {
        useCallStore.getState().updateActiveCall({
          participants: [...(active.participants || []), fromUser],
        });
      }
    };

    const onAnswer = async ({ fromUserId, answer }) => {
      const pc = peerConnectionsRef.current[fromUserId];
      if (!pc) return;
      await pc.setRemoteDescription(new RTCSessionDescription(answer));
      await flushPendingCandidates(fromUserId, pc);
    };

    const onIceCandidate = async ({ fromUserId, candidate }) => {
      const pc = peerConnectionsRef.current[fromUserId];
      if (pc && pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // ignore stale candidate
        }
      } else {
        if (!pendingCandidatesRef.current[fromUserId]) {
          pendingCandidatesRef.current[fromUserId] = [];
        }
        pendingCandidatesRef.current[fromUserId].push(candidate);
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

    const onUserLeft = ({ userId: peerId }) => {
      const pc = peerConnectionsRef.current[peerId];
      if (pc) {
        pc.close();
        delete peerConnectionsRef.current[peerId];
      }
      useCallStore.getState().removeRemoteStream(peerId);
    };

    const onMediaState = ({ userId: peerId, audioEnabled, videoEnabled, screenSharing }) => {
      useCallStore.getState().setRemoteMediaState(peerId, {
        audioEnabled,
        videoEnabled,
        screenSharing,
      });
    };

    socket.on("call:incoming", onIncoming);
    socket.on("call:accepted", onAccepted);
    socket.on("webrtc:offer", onOffer);
    socket.on("webrtc:answer", onAnswer);
    socket.on("webrtc:ice-candidate", onIceCandidate);
    socket.on("call:declined", onDeclined);
    socket.on("call:ended", onEnded);
    socket.on("call:user-left", onUserLeft);
    socket.on("call:media-state", onMediaState);

    return () => {
      socket.off("call:incoming", onIncoming);
      socket.off("call:accepted", onAccepted);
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
    createAndSendOffer,
    createPeerConnection,
    flushPendingCandidates,
    cleanupMediaAndPeers,
  ]);
}
