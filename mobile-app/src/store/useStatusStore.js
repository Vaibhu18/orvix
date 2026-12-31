import { create } from "zustand";
import { api } from "../services/api";

export const useStatusStore = create((set, get) => ({
  myStatuses: [],
  others: [],
  loading: false,

  fetchStatuses: async () => {
    set({ loading: true });
    try {
      const { data } = await api.get("/statuses");
      set({
        myStatuses: data.myStatuses || [],
        others: data.others || [],
        loading: false,
      });
    } catch {
      set({ loading: false });
    }
  },

  addMyStatus: (status) => {
    set((state) => ({ myStatuses: [...state.myStatuses, status] }));
  },

  handleIncomingStatus: (status, myId) => {
    const ownerId = (status.ownerId || status.userId?._id || status.userId)?.toString();
    if (!ownerId || ownerId === myId) return;
    get().fetchStatuses();
  },

  handleStatusViewed: ({ statusId, viewer }) => {
    set((state) => ({
      myStatuses: state.myStatuses.map((s) => {
        if (s._id !== statusId) return s;
        const viewerId = (viewer.userId?._id || viewer.userId)?.toString();
        const already = (s.viewers || []).some(
          (v) => (v.userId?._id || v.userId)?.toString() === viewerId
        );
        if (already) return s;
        return { ...s, viewers: [...(s.viewers || []), viewer] };
      }),
    }));
  },

  handleStatusDeleted: ({ statusId }) => {
    set((state) => ({
      myStatuses: state.myStatuses.filter((s) => s._id !== statusId),
      others: state.others
        .map((g) => ({
          ...g,
          statuses: g.statuses.filter((s) => s._id !== statusId),
        }))
        .filter((g) => g.statuses.length > 0),
    }));
  },

  markStatusViewedLocal: (statusId) => {
    set((state) => ({
      others: state.others.map((g) => {
        const statuses = g.statuses.map((s) =>
          s._id === statusId ? { ...s, viewedByMe: true } : s
        );
        const hasUnviewed = statuses.some((s) => !s.viewedByMe);
        return { ...g, statuses, hasUnviewed };
      }),
    }));
  },
}));
