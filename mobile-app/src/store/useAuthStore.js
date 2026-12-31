import { create } from "zustand";
import { api, setApiToken } from "../services/api";
import { disconnectSocket } from "../services/socket";
import { unregisterPushToken } from "../services/notifications";
import { getAuthToken, setAuthToken, clearAuthToken } from "../lib/storage";

export const useAuthStore = create((set, get) => ({
  user: null,
  token: null,
  loading: true,
  authError: null,

  checkAuth: async () => {
    const token = await getAuthToken();
    if (!token) {
      setApiToken(null);
      set({ user: null, token: null, loading: false });
      return;
    }
    setApiToken(token);
    try {
      const { data } = await api.get("/auth/me");
      set({ user: data.user, token, loading: false, authError: null });
    } catch {
      await clearAuthToken();
      setApiToken(null);
      set({ user: null, token: null, loading: false });
    }
  },

  loginWithGoogle: async ({ credential, accessToken }) => {
    set({ authError: null });
    const { data } = await api.post("/auth/google", { credential, accessToken });
    await setAuthToken(data.token);
    setApiToken(data.token);
    set({ user: data.user, token: data.token, loading: false, authError: null });
    return data;
  },

  loginWithToken: async (token) => {
    set({ authError: null });
    await setAuthToken(token);
    setApiToken(token);
    try {
      const { data } = await api.get("/auth/me");
      set({ user: data.user, token, loading: false, authError: null });
      return data;
    } catch (err) {
      await clearAuthToken();
      setApiToken(null);
      set({ user: null, token: null, loading: false });
      throw err;
    }
  },

  logout: async () => {
    await unregisterPushToken();
    try {
      await api.post("/auth/logout");
    } catch {
      // proceed with client logout even if network call fails
    }
    disconnectSocket();
    await clearAuthToken();
    setApiToken(null);
    set({ user: null, token: null });
  },

  setUser: (user) => set({ user }),

  updateUserPreferences: (prefs) => {
    const current = get().user;
    if (!current) return;
    set({ user: { ...current, ...prefs } });
  },
}));
