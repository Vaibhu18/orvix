import { create } from "zustand";
import { getSavedTheme, saveTheme } from "../lib/storage";
import { getThemeColors } from "../theme/colors";

export const useUIStore = create((set, get) => ({
  theme: "dark",
  hydrated: false,

  hydrateTheme: async () => {
    const theme = await getSavedTheme();
    set({ theme, hydrated: true });
  },

  toggleTheme: () => {
    const next = get().theme === "dark" ? "light" : "dark";
    saveTheme(next);
    set({ theme: next });
  },

  setTheme: (theme) => {
    saveTheme(theme);
    set({ theme });
  },
}));

export function useColors() {
  const theme = useUIStore((s) => s.theme);
  return getThemeColors(theme);
}
