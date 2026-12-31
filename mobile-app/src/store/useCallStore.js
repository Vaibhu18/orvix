import { create } from "zustand";
import { api } from "../services/api";

export const useCallStore = create((set) => ({
  callLogs: [],
  loadingLogs: false,

  // Active or incoming call state
  activeCall: null,
  /*
    {
      callId,
      conversationId,
      callType: "voice" | "video",
      isGroupCall: boolean,
      direction: "incoming" | "outgoing",
      status: "calling" | "ringing" | "connected",
      caller: { _id, name, avatar },
      remoteUser: { _id, name, avatar },
      participants: [{ _id, name, avatar }], // all unique participants (host + joined + invited)
      joinedIds: string[],
      invitedIds: string[],
      startedAt: number,
      connectedAt: number | null,
    }
  */
  incomingCall: null,
  minimized: false,

  // Media streams & states
  localStream: null,
  remoteStreams: {}, // { [userId]: MediaStream }
  remoteMediaStates: {}, // { [userId]: { audioEnabled, videoEnabled, screenSharing } }
  streamRevision: 0, // bumped whenever tracks are added/removed so RTCView always re-renders

  // Controls state
  audioEnabled: true,
  videoEnabled: true,
  facingMode: "user",
  networkQuality: "good",
  connectionDetail: "",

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
  setLocalStream: (localStream) =>
    set((state) => ({ localStream, streamRevision: state.streamRevision + 1 })),
  setRemoteStream: (userId, stream) =>
    set((state) => ({
      remoteStreams: { ...state.remoteStreams, [String(userId)]: stream },
      streamRevision: state.streamRevision + 1,
    })),
  removeRemoteStream: (userId) =>
    set((state) => {
      const next = { ...state.remoteStreams };
      delete next[String(userId)];
      return { remoteStreams: next, streamRevision: state.streamRevision + 1 };
    }),
  setRemoteMediaState: (userId, mediaState) =>
    set((state) => ({
      remoteMediaStates: { ...state.remoteMediaStates, [String(userId)]: mediaState },
    })),
  setControlState: (patch) => set(patch),
  setNetworkQuality: (networkQuality) => set({ networkQuality }),
  setConnectionDetail: (connectionDetail) => set({ connectionDetail }),

  resetCallState: () =>
    set({
      activeCall: null,
      incomingCall: null,
      minimized: false,
      localStream: null,
      remoteStreams: {},
      remoteMediaStates: {},
      streamRevision: 0,
      audioEnabled: true,
      videoEnabled: true,
      facingMode: "user",
      networkQuality: "good",
      connectionDetail: "",
    }),
}));
