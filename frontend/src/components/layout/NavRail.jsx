import React from "react";
import { useUIStore } from "@/store/useUIStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";
import { useStatusStore } from "@/store/useStatusStore";
import { UserAvatar } from "@/components/common/UserAvatar";
import { cn } from "@/lib/utils";
import {
  BsChatSquareText,
  BsChatSquareTextFill,
} from "react-icons/bs";
import {
  MdOutlineDonutLarge,
  MdOutlineGroups,
  MdGroups,
  MdOutlineCall,
  MdCall,
  MdOutlineArchive,
  MdArchive,
  MdOutlineStarOutline,
  MdStar,
} from "react-icons/md";
import {
  IoSettingsOutline,
  IoSettings,
  IoSunnyOutline,
  IoMoonOutline,
} from "react-icons/io5";

export function NavRail() {
  const activeTab = useUIStore((s) => s.activeTab);
  const setActiveTab = useUIStore((s) => s.setActiveTab);
  const theme = useUIStore((s) => s.theme);
  const toggleTheme = useUIStore((s) => s.toggleTheme);
  const user = useAuthStore((s) => s.user);
  const conversations = useChatStore((s) => s.conversations);
  const othersStatuses = useStatusStore((s) => s.others);

  const archivedSet = new Set(user?.archivedChats || []);
  const unreadChatsCount = conversations.filter(
    (c) =>
      !archivedSet.has(c._id) &&
      ((c.unreadCount || 0) > 0 || (user?.markedUnreadChats || []).includes(c._id))
  ).length;
  const archivedCount = conversations.filter((c) => archivedSet.has(c._id)).length;
  const hasUnviewedStatus = othersStatuses.some((g) => g.hasUnviewed);

  const topItems = [
    {
      id: "chats",
      label: "Chats",
      icon: BsChatSquareText,
      activeIcon: BsChatSquareTextFill,
      badge: unreadChatsCount > 0 ? unreadChatsCount : null,
    },
    {
      id: "status",
      label: "Status",
      icon: MdOutlineDonutLarge,
      activeIcon: MdOutlineDonutLarge,
      dot: hasUnviewedStatus,
    },
    {
      id: "groups",
      label: "Communities / Groups",
      icon: MdOutlineGroups,
      activeIcon: MdGroups,
    },
    {
      id: "calls",
      label: "Calls",
      icon: MdOutlineCall,
      activeIcon: MdCall,
    },
    {
      id: "starred",
      label: "Starred messages",
      icon: MdOutlineStarOutline,
      activeIcon: MdStar,
    },
    {
      id: "archived",
      label: "Archived",
      icon: MdOutlineArchive,
      activeIcon: MdArchive,
      badge: archivedCount > 0 ? archivedCount : null,
    },
  ];

  return (
    <aside className="hidden md:flex h-full w-[60px] shrink-0 flex-col items-center justify-between border-r border-wa-border bg-wa-rail py-3 select-none">
      {/* Top Icons */}
      <div className="flex flex-col items-center gap-2">
        {topItems.map((item) => {
          const isActive = activeTab === item.id;
          const Icon = isActive ? item.activeIcon : item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              title={item.label}
              className={cn(
                "relative flex size-10 items-center justify-center rounded-full transition-colors cursor-pointer",
                isActive
                  ? "bg-[#ede9fe] text-[#5008c8] dark:bg-[#27272f] dark:text-white"
                  : "text-wa-icon hover:bg-wa-hover hover:text-wa-text"
              )}
            >
              <Icon className="size-[21px]" />
              {item.badge && (
                <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full orvix-gradient px-1 text-[10px] font-semibold text-white">
                  {item.badge > 99 ? "99+" : item.badge}
                </span>
              )}
              {item.dot && !item.badge && (
                <span className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-[#A000F0] ring-2 ring-wa-rail" />
              )}
            </button>
          );
        })}
      </div>

      {/* Bottom Icons */}
      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={toggleTheme}
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          className="flex size-10 items-center justify-center rounded-full text-wa-icon transition-colors hover:bg-wa-hover hover:text-wa-text cursor-pointer"
        >
          {theme === "dark" ? <IoSunnyOutline className="size-[21px]" /> : <IoMoonOutline className="size-[20px]" />}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("settings")}
          title="Settings"
          className={cn(
            "flex size-10 items-center justify-center rounded-full transition-colors cursor-pointer",
            activeTab === "settings"
              ? "bg-[#ede9fe] text-[#5008c8] dark:bg-[#27272f] dark:text-white"
              : "text-wa-icon hover:bg-wa-hover hover:text-wa-text"
          )}
        >
          {activeTab === "settings" ? (
            <IoSettings className="size-[21px]" />
          ) : (
            <IoSettingsOutline className="size-[21px]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("profile")}
          title="Profile"
          className={cn(
            "mt-1 flex size-9 items-center justify-center rounded-full p-0.5 transition-all cursor-pointer",
            activeTab === "profile" ? "ring-2 ring-wa-teal" : "hover:opacity-90"
          )}
        >
          <UserAvatar src={user?.avatar} name={user?.name} size="sm" />
        </button>
      </div>
    </aside>
  );
}
