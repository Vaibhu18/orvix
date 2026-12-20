import { useEffect, useRef, useCallback } from "react";
import { api } from "@/services/api";
import { getSocket } from "@/services/socket";
import { useAuthStore } from "@/store/useAuthStore";
import { useCallStore } from "@/store/useCallStore";
import { toast } from "@/store/useToastStore";
import { getFallbackIceServers } from "@/lib/webrtcConfig";
import { useRingtone } from "./useRingtone";

/**
 * Native WebRTC tuning helpers (zero third-party SDKs):
 * - Opus FEC + DTX + 20ms packetization for crisp, low-delay voice on weak & strong networks.
 * - Adaptive video bitrate / resolution / framerate scaling while prioritizing audio packets.
 */
const VIDEO_PROFILES = {
  good: { maxBitrate: 1_500_000, maxFramerate: 30, scaleResolutionDownBy: 1, degradationPreference: "balanced" },
  fair: { maxBitrate: 600_000, maxFramerate: 24, scaleResolutionDownBy: 1.5, degradationPreference: "balanced" },
  poor: { maxBitrate: 220_000, maxFramerate: 15, scaleResolutionDownBy: 2.2, degradationPreference: "maintain-framerate" },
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
        // Always prioritize voice packets ahead of video on congested networks
        params.encodings[0].maxBitrate = 48_000;
        params.encodings[0].priority = "high";
        params.encodings[0].networkPriority = "high";
      } else if (sender.track.kind === "video") {
        const isScreen = sender.track.contentHint === "detail";
        params.encodings[0].maxBitrate = isScreen
          ? Math.max(profile.maxBitrate, 1_200_000)
          : profile.maxBitrate;
        params.encodings[0].maxFramerate = isScreen ? 15 : profile.maxFramerate;
        params.encodings[0].scaleResolutionDownBy = isScreen ? 1 : profile.scaleResolutionDownBy;
        params.encodings[0].priority = "medium";
        params.encodings[0].networkPriority = "medium";
        params.degradationPreference = profile.degradationPreference;
      }
      await sender.setParameters(params);
    } catch {
      // Browser may reject unsupported optional encoding fields
    }
  }
}

/**
 * Complete peer-to-peer WebRTC calling hook (1-to-1 and mesh group calls).
 * Supports voice/video calls, screen sharing, camera flip, device switching,
 * noise suppression toggle, adaptive 4G bitrate/Opus FEC tuning, and group escalation.
 */
export function useWebRTC() {
  const user = useAuthStore((s) => s.user);
  const peerConnectionsRef = useRef({}); // { [peerId]: RTCPeerConnection }
  const pendingCandidatesRef = useRef({}); // { [peerId]: RTCIceCandidateInit[] }
  const disconnectTimersRef = useRef({}); // { [peerId]: timeoutId }
  const prevNetStatsRef = useRef({}); // { [peerId]: { lost, received } }
  const statsIntervalRef = useRef(null);
  const currentQualityRef = useRef("good");
  const iceServersRef = useRef(getFallbackIceServers());
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const { playIncoming, playRingback, stop: stopRingtone } = useRingtone();

  // Fetch ICE servers from backend (STUN + optional TURN)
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
            if (report.type === "candidate-pair" && report.state === "succeeded" && report.nominated) {
              if (typeof report.currentRoundTripTime === "number") {
                rttMs = report.currentRoundTripTime * 1000;
              }
            }
            if (report.type === "inbound-rtp" && (report.kind === "audio" || report.kind === "video")) {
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
    stopRingtone();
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

    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }

    useCallStore.getState().resetCallState();
    useCallStore.getState().fetchCallLogs();
  }, [stopRingtone, stopStatsMonitor]);

  const getLocalMedia = useCallback(async ({ callType, audioDeviceId, videoDeviceId, facingMode = "user", noiseSuppression = true }) => {
    const audioConstraints = {
      deviceId: audioDeviceId ? { exact: audioDeviceId } : undefined,
      echoCancellation: true,
      autoGainControl: true,
      noiseSuppression,
      sampleRate: { ideal: 48000 },
      channelCount: { ideal: 1 },
    };

    const makeVideoConstraints = (useExactFacing) => {
      if (callType !== "video") return false;
      if (videoDeviceId) {
        return {
          deviceId: { exact: videoDeviceId },
          width: { ideal: 1280, max: 1280 },
          height: { ideal: 720, max: 720 },
          frameRate: { ideal: 30, max: 30 },
        };
      }
      return {
        facingMode: useExactFacing ? { exact: facingMode } : { ideal: facingMode },
        width: { ideal: 1280, max: 1280 },
        height: { ideal: 720, max: 720 },
        frameRate: { ideal: 30, max: 30 },
      };
    };

    let stream;
    try {
      // Force front camera ("user") first when no specific deviceId is selected
      stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: makeVideoConstraints(!videoDeviceId),
      });
    } catch (err) {
      // Fallback for single-camera / desktop webcams that reject { exact: "user" }
      if (callType === "video" && !videoDeviceId && (err.name === "OverconstrainedError" || err.name === "NotFoundError")) {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: makeVideoConstraints(false),
        });
      } else {
        throw err;
      }
    }

    stream.getAudioTracks().forEach((t) => {
      t.enabled = true;
      if ("contentHint" in t) t.contentHint = "speech";
    });
    stream.getVideoTracks().forEach((t) => {
      t.enabled = true;
      if ("contentHint" in t) t.contentHint = "motion";
    });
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

      // Attach local tracks
      const stream = localStreamRef.current;
      if (stream) {
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
      }

      // Apply low-latency audio-priority & adaptive video encoding profile
      applySenderEncodings(pc, currentQualityRef.current);

      // If screen sharing is active, replace video sender track
      if (screenStreamRef.current) {
        const screenTrack = screenStreamRef.current.getVideoTracks()[0];
        if (screenTrack) {
          const sender = pc.getSenders().find((s) => s.track?.kind === "video");
          if (sender) sender.replaceTrack(screenTrack).catch(() => {});
        }
      }

      pc.ontrack = (event) => {
        // Minimize jitter-buffer playout delay where supported (Chromium)
        if (event.receiver && "playoutDelayHint" in event.receiver) {
          try {
            event.receiver.playoutDelayHint = 0.06;
          } catch {
            // ignore unsupported
          }
        }
        const [remoteStream] = event.streams;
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
          stopRingtone();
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
          // Recover smoothly from brief Wi-Fi <-> 4G handoffs
          if (!disconnectTimersRef.current[peerId]) {
            disconnectTimersRef.current[peerId] = setTimeout(() => {
              delete disconnectTimersRef.current[peerId];
              if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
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
    [stopRingtone, startStatsMonitor]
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

  /**
   * Public actions registered into useCallStore.handlers
   */
  const startCall = useCallback(
    async ({ targetUsers, conversationId, callType = "voice", isGroupCall = false }) => {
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
        const { noiseSuppression, selectedAudioInput, selectedVideoInput } =
          useCallStore.getState();
        // Always start every new video call with the front camera ("user")
        useCallStore.getState().setControlState({ facingMode: "user" });
        await getLocalMedia({
          callType,
          audioDeviceId: selectedAudioInput,
          videoDeviceId: selectedVideoInput,
          facingMode: "user",
          noiseSuppression,
        });
      } catch (err) {
        toast.error("Could not access microphone/camera. Please check permissions.");
        return;
      }

      const targets = targetUsers.filter((u) => u && u._id !== user?._id);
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
            screenSharing: false,
          });
          playRingback();
        }
      );
    },
    [user?._id, loadIceServers, getLocalMedia, cleanupMediaAndPeers, playRingback]
  );

  const acceptCall = useCallback(async () => {
    const incoming = useCallStore.getState().incomingCall;
    if (!incoming) return;
    stopRingtone();

    try {
      await loadIceServers();
      const { noiseSuppression, selectedAudioInput, selectedVideoInput } =
        useCallStore.getState();
      // Always answer every incoming video call with the front camera ("user")
      useCallStore.getState().setControlState({ facingMode: "user" });
      await getLocalMedia({
        callType: incoming.callType,
        audioDeviceId: selectedAudioInput,
        videoDeviceId: selectedVideoInput,
        facingMode: "user",
        noiseSuppression,
      });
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
      screenSharing: false,
    });

    getSocket()?.emit("call:accept", { callId: incoming.callId });
  }, [stopRingtone, loadIceServers, getLocalMedia]);

  const declineCall = useCallback(() => {
    const incoming = useCallStore.getState().incomingCall;
    stopRingtone();
    if (incoming) {
      getSocket()?.emit("call:decline", { callId: incoming.callId, reason: "declined" });
      useCallStore.getState().setIncomingCall(null);
      useCallStore.getState().fetchCallLogs();
    }
  }, [stopRingtone]);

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
    stream.getAudioTracks().forEach((t) => (t.enabled = next));
    useCallStore.getState().setControlState({ audioEnabled: next });

    const active = useCallStore.getState().activeCall;
    if (active) {
      getSocket()?.emit("call:media-state", {
        callId: active.callId,
        audioEnabled: next,
        videoEnabled: useCallStore.getState().videoEnabled,
        screenSharing: useCallStore.getState().screenSharing,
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
    } else if (next) {
      // Escalate voice call to include camera video
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
        const newTrack = camStream.getVideoTracks()[0];
        stream.addTrack(newTrack);
        Object.values(peerConnectionsRef.current).forEach((pc) => {
          pc.addTrack(newTrack, stream);
        });
        useCallStore.getState().updateActiveCall({ callType: "video" });
      } catch {
        toast.error("Camera permission denied.");
        return;
      }
    }

    useCallStore.getState().setControlState({ videoEnabled: next });
    getSocket()?.emit("call:media-state", {
      callId: active.callId,
      audioEnabled: useCallStore.getState().audioEnabled,
      videoEnabled: next,
      screenSharing: useCallStore.getState().screenSharing,
    });
  }, []);

  const switchCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const currentFacing = useCallStore.getState().facingMode;
    const nextFacing = currentFacing === "user" ? "environment" : "user";

    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing } },
      });
      const newTrack = newStream.getVideoTracks()[0];
      const oldTrack = stream.getVideoTracks()[0];
      if (oldTrack) {
        stream.removeTrack(oldTrack);
        oldTrack.stop();
      }
      stream.addTrack(newTrack);

      Object.values(peerConnectionsRef.current).forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (sender) sender.replaceTrack(newTrack).catch(() => {});
      });

      useCallStore.getState().setControlState({ facingMode: nextFacing });
      useCallStore.getState().setLocalStream(new MediaStream(stream.getTracks()));
    } catch {
      toast.error("Could not switch camera on this device.");
    }
  }, []);

  const toggleScreenShare = useCallback(async () => {
    const active = useCallStore.getState().activeCall;
    if (!active) return;

    const currentlySharing = useCallStore.getState().screenSharing;
    if (currentlySharing) {
      // Stop screen sharing & revert to camera track
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
      useCallStore.getState().setScreenStream(null);
      const camTrack = localStreamRef.current?.getVideoTracks()[0];
      Object.values(peerConnectionsRef.current).forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (sender && camTrack) sender.replaceTrack(camTrack).catch(() => {});
      });
      useCallStore.getState().setControlState({ screenSharing: false });
      getSocket()?.emit("call:media-state", {
        callId: active.callId,
        audioEnabled: useCallStore.getState().audioEnabled,
        videoEnabled: useCallStore.getState().videoEnabled,
        screenSharing: false,
      });
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      screenStreamRef.current = displayStream;
      useCallStore.getState().setScreenStream(displayStream);
      const screenTrack = displayStream.getVideoTracks()[0];
      if (screenTrack && "contentHint" in screenTrack) screenTrack.contentHint = "detail";

      Object.values(peerConnectionsRef.current).forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (sender) sender.replaceTrack(screenTrack).catch(() => {});
        else pc.addTrack(screenTrack, displayStream);
      });

      screenTrack.onended = () => {
        if (useCallStore.getState().screenSharing) {
          toggleScreenShare();
        }
      };

      useCallStore.getState().setControlState({ screenSharing: true });
      getSocket()?.emit("call:media-state", {
        callId: active.callId,
        audioEnabled: useCallStore.getState().audioEnabled,
        videoEnabled: useCallStore.getState().videoEnabled,
        screenSharing: true,
      });
    } catch {
      // User cancelled share picker
    }
  }, []);

  const switchAudioInput = useCallback(async (deviceId) => {
    const stream = localStreamRef.current;
    if (!stream) return;
    try {
      const newAudio = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: { exact: deviceId },
          noiseSuppression: useCallStore.getState().noiseSuppression,
          echoCancellation: true,
        },
      });
      const newTrack = newAudio.getAudioTracks()[0];
      newTrack.enabled = useCallStore.getState().audioEnabled;
      const oldTrack = stream.getAudioTracks()[0];
      if (oldTrack) {
        stream.removeTrack(oldTrack);
        oldTrack.stop();
      }
      stream.addTrack(newTrack);
      Object.values(peerConnectionsRef.current).forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === "audio");
        if (sender) sender.replaceTrack(newTrack).catch(() => {});
      });
      useCallStore.getState().setControlState({ selectedAudioInput: deviceId });
    } catch {
      toast.error("Unable to switch microphone.");
    }
  }, []);

  const switchVideoInput = useCallback(async (deviceId) => {
    const stream = localStreamRef.current;
    if (!stream) return;
    try {
      const newCam = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: deviceId } },
      });
      const newTrack = newCam.getVideoTracks()[0];
      newTrack.enabled = useCallStore.getState().videoEnabled;
      const oldTrack = stream.getVideoTracks()[0];
      if (oldTrack) {
        stream.removeTrack(oldTrack);
        oldTrack.stop();
      }
      stream.addTrack(newTrack);
      Object.values(peerConnectionsRef.current).forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (sender) sender.replaceTrack(newTrack).catch(() => {});
      });
      useCallStore.getState().setControlState({ selectedVideoInput: deviceId });
      useCallStore.getState().setLocalStream(new MediaStream(stream.getTracks()));
    } catch {
      toast.error("Unable to switch camera.");
    }
  }, []);

  const toggleNoiseSuppression = useCallback(async () => {
    const next = !useCallStore.getState().noiseSuppression;
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (track?.applyConstraints) {
      try {
        await track.applyConstraints({ noiseSuppression: next, echoCancellation: true });
      } catch {
        // unsupported constraint fallback
      }
    }
    useCallStore.getState().setControlState({ noiseSuppression: next });
  }, []);

  const setAudioOutput = useCallback((deviceId) => {
    useCallStore.getState().setControlState({ selectedAudioOutput: deviceId });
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

  // Register handlers into Zustand store
  useEffect(() => {
    useCallStore.getState().registerHandlers({
      startCall,
      acceptCall,
      declineCall,
      endCall,
      toggleAudio,
      toggleVideo,
      switchCamera,
      toggleScreenShare,
      setAudioOutput,
      switchAudioInput,
      switchVideoInput,
      toggleNoiseSuppression,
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
    toggleScreenShare,
    setAudioOutput,
    switchAudioInput,
    switchVideoInput,
    toggleNoiseSuppression,
    addParticipant,
  ]);

  // Listen to WebRTC & Call signaling Socket.IO events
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
      playIncoming();
    };

    const onAccepted = async ({ callId, userId: peerId, user: peerInfo }) => {
      stopRingtone();
      const active = useCallStore.getState().activeCall;
      if (!active || active.callId !== callId) return;

      const exists = (active.participants || []).some((p) => p._id === peerId);
      useCallStore.getState().updateActiveCall({
        status: "connected",
        connectedAt: active.connectedAt || Date.now(),
        participants: exists ? active.participants : [...(active.participants || []), peerInfo],
      });

      // Existing participant creates WebRTC offer to newly joined peer
      await createAndSendOffer(peerId, callId);
    };

    const onOffer = async ({ callId, fromUserId, fromUser, offer }) => {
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
          // ignore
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
  }, [user?._id, playIncoming, stopRingtone, createAndSendOffer, createPeerConnection, flushPendingCandidates, cleanupMediaAndPeers]);
}
