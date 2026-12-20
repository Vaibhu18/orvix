import React from "react";
import { useAuthStore } from "@/store/useAuthStore";
import { useUIStore } from "@/store/useUIStore";
import { Switch } from "@/components/ui/switch";
import { UserAvatar } from "@/components/common/UserAvatar";
import { api } from "@/services/api";
import { toast } from "@/store/useToastStore";
import {
  IoArrowBack,
  IoMoonOutline,
  IoSunnyOutline,
  IoLogOutOutline,
  IoLockClosedOutline,
} from "react-icons/io5";

export function SettingsPanel() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const logout = useAuthStore((s) => s.logout);
  const theme = useUIStore((s) => s.theme);
  const toggleTheme = useUIStore((s) => s.toggleTheme);
  const setActiveTab = useUIStore((s) => s.setActiveTab);

  const privacy = user?.privacy || {
    lastSeen: "everyone",
    profilePhoto: "everyone",
    about: "everyone",
    readReceipts: true,
  };

  const updatePrivacy = async (patch) => {
    try {
      const { data } = await api.patch("/users/privacy", patch);
      setUser(data.user);
      toast.success("Privacy settings saved");
    } catch {
      toast.error("Failed to save privacy settings");
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-wa-panel">
      <header className="flex h-[60px] shrink-0 items-center gap-4 border-b border-wa-border bg-wa-header px-4 pt-safe">
        <button
          type="button"
          onClick={() => setActiveTab("chats")}
          className="rounded-full p-1.5 text-wa-icon hover:bg-wa-hover cursor-pointer"
        >
          <IoArrowBack className="size-5" />
        </button>
        <h1 className="text-[19px] font-medium text-wa-text">Settings</h1>
      </header>

      <div className="flex-1 overflow-y-auto wa-scrollbar pb-24">
        {/* Profile shortcut */}
        <button
          type="button"
          onClick={() => setActiveTab("profile")}
          className="flex w-full items-center gap-4 border-b border-wa-border px-5 py-4 text-left hover:bg-wa-hover cursor-pointer"
        >
          <UserAvatar src={user?.avatar} name={user?.name} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[16px] font-medium text-wa-text">{user?.name}</p>
            <p className="truncate text-[13px] text-wa-text-secondary">
              {user?.about || "Hey there! I am using Orvix."}
            </p>
          </div>
        </button>

        {/* Appearance */}
        <div className="border-b-8 border-wa-search/60 px-5 py-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-wa-teal">
            Appearance
          </p>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {theme === "dark" ? (
                <IoMoonOutline className="size-5 text-wa-icon" />
              ) : (
                <IoSunnyOutline className="size-5 text-wa-icon" />
              )}
              <div>
                <p className="text-sm font-medium text-wa-text">Dark mode</p>
                <p className="text-xs text-wa-text-secondary">
                  Currently using {theme === "dark" ? "dark" : "light"} theme
                </p>
              </div>
            </div>
            <Switch checked={theme === "dark"} onCheckedChange={toggleTheme} />
          </div>
        </div>

        {/* Privacy */}
        <div className="border-b-8 border-wa-search/60 px-5 py-4 space-y-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-wa-teal">
            <IoLockClosedOutline className="size-4" />
            <span>Privacy</span>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-wa-text">Read receipts</p>
              <p className="text-xs text-wa-text-secondary">
                If turned off, blue ticks won&apos;t be sent for 1-to-1 chats.
              </p>
            </div>
            <Switch
              checked={privacy.readReceipts !== false}
              onCheckedChange={(checked) => updatePrivacy({ readReceipts: checked })}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-wa-text">Last seen &amp; online</label>
            <select
              value={privacy.lastSeen || "everyone"}
              onChange={(e) => updatePrivacy({ lastSeen: e.target.value })}
              className="w-full rounded-lg bg-wa-search px-3 py-2 text-sm text-wa-text focus:outline-none"
            >
              <option value="everyone">Everyone</option>
              <option value="contacts">My contacts</option>
              <option value="nobody">Nobody</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-wa-text">Profile photo</label>
            <select
              value={privacy.profilePhoto || "everyone"}
              onChange={(e) => updatePrivacy({ profilePhoto: e.target.value })}
              className="w-full rounded-lg bg-wa-search px-3 py-2 text-sm text-wa-text focus:outline-none"
            >
              <option value="everyone">Everyone</option>
              <option value="contacts">My contacts</option>
              <option value="nobody">Nobody</option>
            </select>
          </div>
        </div>

        {/* Logout */}
        <button
          type="button"
          onClick={logout}
          className="flex w-full items-center gap-3 px-5 py-4 text-sm font-medium text-wa-danger hover:bg-wa-hover cursor-pointer"
        >
          <IoLogOutOutline className="size-5" />
          <span>Log out</span>
        </button>
      </div>
    </div>
  );
}
