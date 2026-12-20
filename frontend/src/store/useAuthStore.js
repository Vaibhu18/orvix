import { create } from "zustand";
import { api } from "@/services/api";
import { disconnectSocket } from "@/services/socket";

export const useAuthStore = create((set, get) => ({
  user: null,
  token: localStorage.getItem("wa_token") || null,
  loading: true,
  authError: null,

  checkAuth: async () => {
    const token = localStorage.getItem("wa_token");
    if (!token) {
      set({ user: null, token: null, loading: false });
      return;
    }
    try {
      const { data } = await api.get("/auth/me");
      set({ user: data.user, token, loading: false, authError: null });
    } catch {
      localStorage.removeItem("wa_token");
      set({ user: null, token: null, loading: false });
    }
  },

  loginWithGoogle: async ({ credential, accessToken }) => {
    set({ authError: null });
    const { data } = await api.post("/auth/google", { credential, accessToken });
    localStorage.setItem("wa_token", data.token);
    set({ user: data.user, token: data.token, loading: false, authError: null });
    return data;
  },

  logout: async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      // proceed with client logout even if network call fails
    }
    disconnectSocket();
    localStorage.removeItem("wa_token");
    set({ user: null, token: null });
  },

  setUser: (user) => set({ user }),

  updateUserPreferences: (prefs) => {
    const current = get().user;
    if (!current) return;
    set({ user: { ...current, ...prefs } });
  },
}));
