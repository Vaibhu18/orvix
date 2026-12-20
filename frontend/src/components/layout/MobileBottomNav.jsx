import React from "react";
import { useUIStore } from "@/store/useUIStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";
import { useStatusStore } from "@/store/useStatusStore";
import { cn } from "@/lib/utils";
import { BsChatSquareText, BsChatSquareTextFill } from "react-icons/bs";
import { MdOutlineDonutLarge, MdOutlineCall, MdCall, MdOutlineGroups, MdGroups } from "react-icons/md";

export function MobileBottomNav() {
  const activeTab = useUIStore((s) => s.activeTab);
  const setActiveTab = useUIStore((s) => s.setActiveTab);
  const user = useAuthStore((s) => s.user);
  const conversations = useChatStore((s) => s.conversations);
  const othersStatuses = useStatusStore((s) => s.others);

  const archivedSet = new Set(user?.archivedChats || []);
  const unreadChatsCount = conversations.filter(
    (c) =>
      !archivedSet.has(c._id) &&
      ((c.unreadCount || 0) > 0 || (user?.markedUnreadChats || []).includes(c._id))
  ).length;
  const hasUnviewedStatus = othersStatuses.some((g) => g.hasUnviewed);

  const tabs = [
    {
      id: "chats",
      label: "Chats",
      icon: BsChatSquareText,
      activeIcon: BsChatSquareTextFill,
      badge: unreadChatsCount > 0 ? unreadChatsCount : null,
    },
    {
      id: "status",
      label: "Updates",
      icon: MdOutlineDonutLarge,
      activeIcon: MdOutlineDonutLarge,
      dot: hasUnviewedStatus,
    },
    {
      id: "groups",
      label: "Groups",
      icon: MdOutlineGroups,
      activeIcon: MdGroups,
    },
    {
      id: "calls",
      label: "Calls",
      icon: MdOutlineCall,
      activeIcon: MdCall,
    },
  ];

  return (
    <nav className="flex md:hidden h-16 shrink-0 items-center justify-around border-t border-wa-border bg-wa-panel pb-safe select-none">
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        const Icon = isActive ? tab.activeIcon : tab.icon;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className="flex flex-1 flex-col items-center justify-center gap-1 py-1.5"
          >
            <div
              className={cn(
                "relative flex h-8 w-16 items-center justify-center rounded-full transition-colors",
                isActive ? "bg-wa-chip-active-bg text-wa-chip-active-text" : "text-wa-icon"
              )}
            >
              <Icon className="size-[21px]" />
              {tab.badge && (
                <span className="absolute right-2.5 top-0 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-wa-teal px-1 text-[10px] font-semibold text-white">
                  {tab.badge > 99 ? "99+" : tab.badge}
                </span>
              )}
              {tab.dot && !tab.badge && (
                <span className="absolute right-3.5 top-1 size-2 rounded-full bg-wa-teal" />
              )}
            </div>
            <span
              className={cn(
                "text-[11px] font-medium",
                isActive ? "text-wa-text font-semibold" : "text-wa-text-secondary"
              )}
            >
              {tab.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
