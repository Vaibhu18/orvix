import React, { useMemo, useState } from "react";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";
import { useUIStore } from "@/store/useUIStore";
import { ChatListItem } from "./ChatListItem";
import { ConfirmModal } from "@/components/common/ConfirmModal";
import { OrvixLogo } from "@/components/common/OrvixLogo";
import { getConversationDisplay, getLastMessagePreview } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { api } from "@/services/api";
import { toast } from "@/store/useToastStore";
import {
  IoSearch,
  IoClose,
  IoCameraOutline,
  IoEllipsisVertical,
  IoChatbubbleEllipsesOutline,
  IoMoonOutline,
  IoSunnyOutline,
} from "react-icons/io5";
import { BiMessageSquareAdd } from "react-icons/bi";
import { MdOutlineArchive, MdGroups } from "react-icons/md";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

export function ChatList({ mode = "chats" }) {
  // mode: "chats" | "groups" | "archived"
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const conversations = useChatStore((s) => s.conversations);
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const selectConversation = useChatStore((s) => s.selectConversation);
  const removeConversation = useChatStore((s) => s.removeConversation);
  const searchQuery = useChatStore((s) => s.searchQuery);
  const setSearchQuery = useChatStore((s) => s.setSearchQuery);
  const activeFilter = useChatStore((s) => s.activeFilter);
  const setActiveFilter = useChatStore((s) => s.setActiveFilter);
  const loadingConversations = useChatStore((s) => s.loadingConversations);

  const setActiveTab = useUIStore((s) => s.setActiveTab);
  const setNewChatOpen = useUIStore((s) => s.setNewChatOpen);
  const setNewGroupOpen = useUIStore((s) => s.setNewGroupOpen);
  const setCreateStatusOpen = useUIStore((s) => s.setCreateStatusOpen);
  const theme = useUIStore((s) => s.theme);
  const toggleTheme = useUIStore((s) => s.toggleTheme);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const pinnedSet = useMemo(() => new Set(user?.pinnedChats || []), [user?.pinnedChats]);
  const archivedSet = useMemo(() => new Set(user?.archivedChats || []), [user?.archivedChats]);
  const favoritesSet = useMemo(() => new Set(user?.favoriteChats || []), [user?.favoriteChats]);
  const markedUnreadSet = useMemo(() => new Set(user?.markedUnreadChats || []), [user?.markedUnreadChats]);

  const archivedCount = useMemo(
    () => conversations.filter((c) => archivedSet.has(c._id)).length,
    [conversations, archivedSet]
  );

  const pendingRequestsCount = useMemo(() => {
    const myId = user?._id?.toString();
    return conversations.filter((c) => {
      if (c.isGroup) return false;
      const reqStatus = c.requestStatus || "accepted";
      const requesterId = (c.requestedBy?._id || c.requestedBy || "").toString();
      return reqStatus === "pending" && requesterId !== myId;
    }).length;
  }, [conversations, user?._id]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const myId = user?._id?.toString();

    return conversations
      .filter((c) => {
        const isArch = archivedSet.has(c._id);
        const reqStatus = c.isGroup ? "accepted" : c.requestStatus || "accepted";
        const requesterId = (c.requestedBy?._id || c.requestedBy || "").toString();
        const isIncomingReq = reqStatus === "pending" && requesterId !== myId;

        if (activeFilter === "requests") {
          return isIncomingReq;
        }
        if (mode === "archived") return isArch;
        if (mode === "groups") return c.isGroup && !isArch;
        if (isArch) return false;

        if (activeFilter === "unread") {
          return (c.unreadCount || 0) > 0 || markedUnreadSet.has(c._id);
        }
        if (activeFilter === "favorites") {
          return favoritesSet.has(c._id);
        }
        if (activeFilter === "groups") {
          return c.isGroup;
        }
        return true;
      })
      .filter((c) => {
        if (!q) return true;
        const display = getConversationDisplay(c, myId);
        const lastPreview = getLastMessagePreview(c.lastMessage, myId).toLowerCase();
        return display.name.toLowerCase().includes(q) || lastPreview.includes(q);
      })
      .sort((a, b) => {
        const aPin = pinnedSet.has(a._id) ? 1 : 0;
        const bPin = pinnedSet.has(b._id) ? 1 : 0;
        if (aPin !== bPin) return bPin - aPin;
        return new Date(b.lastMessageAt || 0) - new Date(a.lastMessageAt || 0);
      });
  }, [conversations, mode, activeFilter, searchQuery, user?._id, archivedSet, pinnedSet, favoritesSet, markedUnreadSet]);

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/conversations/${deleteTarget._id}`);
      removeConversation(deleteTarget._id);
      toast.success(deleteTarget.isGroup ? "Group removed" : "Chat deleted");
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.userMessage || "Failed to delete chat");
    } finally {
      setDeleting(false);
    }
  };

  const title =
    mode === "archived" ? "Archived" : mode === "groups" ? "Groups" : "Chats";

  const chips = [
    { id: "all", label: "All" },
    {
      id: "requests",
      label: pendingRequestsCount > 0 ? `Requests (${pendingRequestsCount})` : "Requests",
    },
    { id: "unread", label: "Unread" },
    { id: "favorites", label: "Favorites" },
    { id: "groups", label: "Groups" },
  ];

  return (
    <div className="relative flex h-full w-full flex-col bg-wa-panel">
      {/* Header */}
      <header className="flex h-[60px] shrink-0 items-center justify-between px-4 pt-safe">
        <div className="flex items-center gap-3">
          {mode === "archived" && (
            <button
              type="button"
              onClick={() => setActiveTab("chats")}
              className="rounded-full p-1.5 text-wa-icon hover:bg-wa-hover md:hidden"
            >
              <IoClose className="size-5" />
            </button>
          )}
          <h1 className="flex items-center text-[22px] font-bold tracking-tight text-[#11102B] dark:text-white">
            {mode === "chats" ? (
              <OrvixLogo
                variant="full"
                className="gap-1.5"
                iconClassName="size-7 md:hidden"
                textClassName="text-[22px] font-bold bg-gradient-to-r from-[#0088F8] via-[#2040F0] to-[#7818F8] bg-clip-text text-transparent dark:text-white dark:bg-none"
              />
            ) : (
              <span>{title}</span>
            )}
          </h1>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Mobile camera shortcut to create media status */}
          <button
            type="button"
            onClick={() => setCreateStatusOpen(true)}
            title="Camera / New Status"
            className="flex md:hidden size-9 items-center justify-center rounded-full text-wa-icon transition-colors hover:bg-wa-hover"
          >
            <IoCameraOutline className="size-5" />
          </button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                title="Menu"
                className="flex size-9 items-center justify-center rounded-full text-wa-icon transition-colors hover:bg-wa-hover hover:text-wa-text cursor-pointer"
              >
                <IoEllipsisVertical className="size-5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setNewChatOpen(true)}>New chat</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setNewGroupOpen(true)}>New group</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setActiveTab("starred")}>Starred messages</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setActiveTab("archived")}>Archived chats</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setActiveTab("profile")}>Profile</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setActiveTab("settings")}>Settings</DropdownMenuItem>
              <DropdownMenuItem onClick={toggleTheme} className="md:hidden">
                {theme === "dark" ? (
                  <>
                    <IoSunnyOutline className="size-4" /> Light mode
                  </>
                ) : (
                  <>
                    <IoMoonOutline className="size-4" /> Dark mode
                  </>
                )}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem destructive onClick={logout}>
                Log out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <button
            type="button"
            onClick={() => setNewChatOpen(true)}
            title="New chat"
            className="hidden md:flex size-9 items-center justify-center rounded-full orvix-gradient text-white shadow-sm transition hover:brightness-110 active:scale-95 cursor-pointer"
          >
            <BiMessageSquareAdd className="size-[19px]" />
          </button>
        </div>
      </header>

      {/* Search bar */}
      <div className="px-3 pb-2.5">
        <div className="flex h-10 items-center gap-3 rounded-full bg-wa-search px-4">
          <IoSearch className="size-[17px] shrink-0 text-wa-text-secondary" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search or start a new chat"
            className="w-full bg-transparent text-[14.5px] text-wa-text placeholder:text-wa-text-secondary focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="text-wa-text-secondary hover:text-wa-text"
            >
              <IoClose className="size-4" />
            </button>
          )}
        </div>
      </div>

      {/* Filter chips */}
      {mode === "chats" && (
        <div className="flex items-center gap-2 overflow-x-auto px-3 pb-3 no-scrollbar">
          {chips.map((chip) => {
            const active = activeFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setActiveFilter(chip.id)}
                className={cn(
                  "shrink-0 rounded-full border px-3.5 py-1 text-[13px] font-medium transition-colors cursor-pointer",
                  active
                    ? "border-[#7818F8]/40 bg-[#ede9fe] text-[#5008C8] dark:border-[#0088F8]/40 dark:bg-[#0088F8]/15 dark:text-[#60b4ff]"
                    : "border-[#e5e0fa] bg-transparent text-wa-text-secondary hover:bg-wa-hover hover:text-wa-text dark:border-white/[0.12]"
                )}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Archived shortcut row (visible inside main chats view) */}
      {mode === "chats" && archivedCount > 0 && activeFilter === "all" && !searchQuery && (
        <button
          type="button"
          onClick={() => setActiveTab("archived")}
          className="flex items-center gap-4 px-5 py-2.5 text-left transition-colors hover:bg-wa-hover"
        >
          <MdOutlineArchive className="size-5 text-wa-teal" />
          <span className="flex-1 text-[15px] font-medium text-wa-text">Archived</span>
          <span className="text-[12px] font-medium text-wa-teal">{archivedCount}</span>
        </button>
      )}

      {/* Chat List */}
      <div className="flex-1 overflow-y-auto wa-scrollbar pb-20 md:pb-2">
        {loadingConversations && conversations.length === 0 ? (
          <div className="space-y-3 p-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center gap-3 animate-pulse">
                <div className="size-12 rounded-full bg-wa-search" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-1/2 rounded bg-wa-search" />
                  <div className="h-3 w-3/4 rounded bg-wa-search" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredConversations.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            {mode === "groups" ? (
              <MdGroups className="mb-3 size-12 text-wa-text-secondary/50" />
            ) : (
              <IoChatbubbleEllipsesOutline className="mb-3 size-12 text-wa-text-secondary/50" />
            )}
            <p className="text-[14px] text-wa-text-secondary">
              {searchQuery
                ? "No chats match your search"
                : mode === "archived"
                ? "No archived chats"
                : mode === "groups"
                ? "No groups yet. Create one to get started!"
                : "No chats yet. Start a new conversation!"}
            </p>
            {mode !== "archived" && (
              <button
                type="button"
                onClick={() => (mode === "groups" ? setNewGroupOpen(true) : setNewChatOpen(true))}
                className="mt-4 rounded-full bg-wa-teal px-5 py-2 text-sm font-medium text-white transition hover:opacity-90 cursor-pointer"
              >
                {mode === "groups" ? "New group" : "Start a chat"}
              </button>
            )}
          </div>
        ) : (
          filteredConversations.map((conv) => (
            <ChatListItem
              key={conv._id}
              conversation={conv}
              isActive={conv._id === activeConversationId}
              onSelect={selectConversation}
              onDeleteRequest={setDeleteTarget}
            />
          ))
        )}
      </div>

      {/* Mobile Floating Action Button (FAB) */}
      <button
        type="button"
        onClick={() => (mode === "groups" ? setNewGroupOpen(true) : setNewChatOpen(true))}
        title={mode === "groups" ? "New group" : "New chat"}
        className="flex md:hidden fixed bottom-20 right-4 z-20 size-14 items-center justify-center rounded-2xl bg-wa-teal text-white shadow-lg transition-transform active:scale-95"
      >
        <BiMessageSquareAdd className="size-6" />
      </button>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={deleteTarget?.isGroup ? `Delete "${deleteTarget?.groupName}"?` : "Delete this chat?"}
        description={
          deleteTarget?.isGroup
            ? "This will permanently remove the group and its messages if you are an admin, or remove it from your chat list."
            : "Messages in this chat will be cleared from your account."
        }
        confirmLabel="Delete"
        destructive
        loading={deleting}
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
}
