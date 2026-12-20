import { create } from "zustand";
import { api } from "@/services/api";

export const useCallStore = create((set, get) => ({
  callLogs: [],
  loadingLogs: false,

  // Active or ringing call state
  activeCall: null,
  /*
    activeCall shape:
    {
      callId,
      conversationId,
      callType: "voice" | "video",
      isGroupCall: boolean,
      direction: "incoming" | "outgoing",
      status: "calling" | "ringing" | "connected",
      remoteUser: { _id, name, avatar }, // primary peer for 1:1
      participants: [{ _id, name, avatar }],
      startedAt: Date.now(),
      connectedAt: null,
    }
  */
  incomingCall: null,
  minimized: false,
  callViewMode: "popup", // "popup" | "maximized" | "minimized"

  // Media streams & tracks
  localStream: null,
  screenStream: null,
  remoteStreams: {}, // { [userId]: MediaStream }
  remoteMediaStates: {}, // { [userId]: { audioEnabled, videoEnabled, screenSharing } }

  // Controls state
  audioEnabled: true,
  videoEnabled: true,
  screenSharing: false,
  noiseSuppression: true,
  networkQuality: "good", // "good" | "fair" | "poor"
  selectedAudioInput: "",
  selectedVideoInput: "",
  selectedAudioOutput: "",
  facingMode: "user", // "user" | "environment"

  // Call action triggers registered by useWebRTC hook
  handlers: {
    startCall: null,
    acceptCall: null,
    declineCall: null,
    endCall: null,
    toggleAudio: null,
    toggleVideo: null,
    switchCamera: null,
    toggleScreenShare: null,
    setAudioOutput: null,
    switchAudioInput: null,
    switchVideoInput: null,
    toggleNoiseSuppression: null,
    addParticipant: null,
  },

  registerHandlers: (handlers) => set({ handlers }),

  fetchCallLogs: async () => {
    set({ loadingLogs: true });
    try {
      const { data } = await api.get("/calls");
      set({ callLogs: data.calls || [], loadingLogs: false });
    } catch {
      set({ loadingLogs: false });
    }
  },

  setIncomingCall: (incomingCall) => set({ incomingCall }),
  setActiveCall: (activeCall) => set({ activeCall }),
  updateActiveCall: (patch) =>
    set((state) => ({
      activeCall: state.activeCall ? { ...state.activeCall, ...patch } : null,
    })),
  setMinimized: (minimized) =>
    set({ minimized, callViewMode: minimized ? "minimized" : "popup" }),
  setCallViewMode: (callViewMode) =>
    set({ callViewMode, minimized: callViewMode === "minimized" }),
  setLocalStream: (localStream) => set({ localStream }),
  setScreenStream: (screenStream) => set({ screenStream }),
  setRemoteStream: (userId, stream) =>
    set((state) => ({
      remoteStreams: { ...state.remoteStreams, [userId]: stream },
    })),
  removeRemoteStream: (userId) =>
    set((state) => {
      const next = { ...state.remoteStreams };
      delete next[userId];
      return { remoteStreams: next };
    }),
  setRemoteMediaState: (userId, mediaState) =>
    set((state) => ({
      remoteMediaStates: { ...state.remoteMediaStates, [userId]: mediaState },
    })),
  setControlState: (patch) => set(patch),
  setNetworkQuality: (networkQuality) => set({ networkQuality }),

  resetCallState: () =>
    set({
      activeCall: null,
      incomingCall: null,
      minimized: false,
      callViewMode: "popup",
      localStream: null,
      screenStream: null,
      remoteStreams: {},
      remoteMediaStates: {},
      audioEnabled: true,
      videoEnabled: true,
      screenSharing: false,
      networkQuality: "good",
      facingMode: "user",
    }),
}));
