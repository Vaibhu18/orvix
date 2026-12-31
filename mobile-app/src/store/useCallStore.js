import { create } from "zustand";
import { api } from "../services/api";

export const useCallStore = create((set) => ({
  callLogs: [],
  loadingLogs: false,

  // Active or incoming call state (matches web useCallStore)
  activeCall: null,
  incomingCall: null,
  minimized: false,

  // Media streams & states
  localStream: null,
  remoteStreams: {}, // { [userId]: MediaStream }
  remoteMediaStates: {}, // { [userId]: { audioEnabled, videoEnabled, screenSharing } }

  // Controls state
  audioEnabled: true,
  videoEnabled: true,
  facingMode: "user", // "user" | "environment"
  networkQuality: "good", // "good" | "fair" | "poor"

  // Handlers registered by useWebRTC hook
  handlers: {
    startCall: null,
    acceptCall: null,
    declineCall: null,
    endCall: null,
    toggleAudio: null,
    toggleVideo: null,
    switchCamera: null,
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

  clearCallLogs: async () => {
    await api.delete("/calls/clear/all");
    set({ callLogs: [] });
  },

  deleteCallLog: async (id) => {
    await api.delete(`/calls/${id}`);
    set((state) => ({
      callLogs: state.callLogs.filter((c) => c._id !== id),
    }));
  },

  setIncomingCall: (incomingCall) => set({ incomingCall }),
  setActiveCall: (activeCall) => set({ activeCall }),
  updateActiveCall: (patch) =>
    set((state) => ({
      activeCall: state.activeCall ? { ...state.activeCall, ...patch } : null,
    })),
  setMinimized: (minimized) => set({ minimized }),
  setLocalStream: (localStream) => set({ localStream }),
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
      localStream: null,
      remoteStreams: {},
      remoteMediaStates: {},
      audioEnabled: true,
      videoEnabled: true,
      facingMode: "user",
      networkQuality: "good",
    }),
}));
