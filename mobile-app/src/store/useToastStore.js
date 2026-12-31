import { create } from "zustand";

let counter = 0;

export const useToastStore = create((set) => ({
  toasts: [],
  show: (message, type = "info", duration = 3000) => {
    const id = ++counter;
    set((state) => ({
      toasts: [...state.toasts.slice(-2), { id, message, type }],
    }));
    setTimeout(() => {
      set((state) => ({
        toasts: state.toasts.filter((t) => t.id !== id),
      }));
    }, duration);
  },
  dismiss: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),
}));

export const toast = {
  success: (msg) => useToastStore.getState().show(msg, "success"),
  error: (msg) => useToastStore.getState().show(msg, "error", 4000),
  info: (msg) => useToastStore.getState().show(msg, "info"),
};
