import { create } from "zustand";

const getInitialTheme = () => {
  const saved = localStorage.getItem("wa_theme");
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "dark";
};

function applyTheme(theme) {
  if (theme === "dark") {
    document.documentElement.classList.add("dark");
  } else {
    document.documentElement.classList.remove("dark");
  }
  localStorage.setItem("wa_theme", theme);
}

const initialTheme = getInitialTheme();
applyTheme(initialTheme);

export const useUIStore = create((set, get) => ({
  theme: initialTheme,
  toggleTheme: () => {
    const next = get().theme === "dark" ? "light" : "dark";
    applyTheme(next);
    set({ theme: next });
  },
  setTheme: (theme) => {
    applyTheme(theme);
    set({ theme });
  },

  // Left panel active tab: "chats" | "status" | "groups" | "calls" | "archived" | "settings" | "profile" | "starred"
  activeTab: "chats",
  setActiveTab: (activeTab) => set({ activeTab }),

  // Right contextual drawer: null | { type: "contact" | "group" | "search" | "starred" | "message-info", data?: any }
  contextDrawer: null,
  openDrawer: (type, data = null) => set({ contextDrawer: { type, data } }),
  closeDrawer: () => set({ contextDrawer: null }),

  // Global modals
  newChatOpen: false,
  setNewChatOpen: (newChatOpen) => set({ newChatOpen }),
  newGroupOpen: false,
  setNewGroupOpen: (newGroupOpen) => set({ newGroupOpen }),
  createStatusOpen: false,
  setCreateStatusOpen: (createStatusOpen) => set({ createStatusOpen }),
  forwardMessageTarget: null,
  setForwardMessageTarget: (forwardMessageTarget) => set({ forwardMessageTarget }),
  lightboxMedia: null, // { url, type, caption }
  setLightboxMedia: (lightboxMedia) => set({ lightboxMedia }),
  viewOnceTarget: null, // message object
  setViewOnceTarget: (viewOnceTarget) => set({ viewOnceTarget }),

  // Highlighted message id for scroll-to-reply / search jump
  highlightMessageId: null,
  setHighlightMessageId: (id) => {
    set({ highlightMessageId: id });
    if (id) {
      setTimeout(() => {
        if (get().highlightMessageId === id) {
          set({ highlightMessageId: null });
        }
      }, 2000);
    }
  },
}));
