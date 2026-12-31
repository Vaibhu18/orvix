import React from "react";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";
import { useUIStore } from "@/store/useUIStore";
import { useCallStore } from "@/store/useCallStore";
import { UserAvatar } from "@/components/common/UserAvatar";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { getConversationDisplay, formatLastSeen } from "@/lib/formatters";
import { api } from "@/services/api";
import { toast } from "@/store/useToastStore";
import {
  IoArrowBack,
  IoVideocamOutline,
  IoCallOutline,
  IoSearch,
  IoEllipsisVertical,
} from "react-icons/io5";

const EMPTY_TYPING = [];

export function ChatHeader({ conversation, onClearChatRequest, onDeleteChatRequest }) {
  const user = useAuthStore((s) => s.user);
  const updateUserPreferences = useAuthStore((s) => s.updateUserPreferences);
  const selectConversation = useChatStore((s) => s.selectConversation);
  const typingUsers = useChatStore((s) => s.typingByConv[conversation._id]) ?? EMPTY_TYPING;
  const openDrawer = useUIStore((s) => s.openDrawer);
  const startCall = useCallStore((s) => s.handlers.startCall);

  const myId = user?._id?.toString();
  const display = getConversationDisplay(conversation, myId);
  const isMuted = (user?.mutedChats || []).includes(conversation._id);
  const isPinned = (user?.pinnedChats || []).includes(conversation._id);

  let subtitle = "";
  if (typingUsers.length > 0) {
    subtitle = conversation.isGroup
      ? `${typingUsers.map((t) => t.userName?.split(" ")[0]).join(", ")} typing...`
      : "typing...";
  } else if (conversation.isGroup) {
    const names = (conversation.participants || [])
      .map((p) => (p._id === myId ? "You" : p.name?.split(" ")[0]))
      .filter(Boolean);
    subtitle = names.slice(0, 5).join(", ") + (names.length > 5 ? ` +${names.length - 5}` : "");
  } else if (display.isOnline) {
    subtitle = "online";
  } else if (display.lastSeen) {
    subtitle = formatLastSeen(display.lastSeen);
  }

  const handleCall = (callType) => {
    if (!conversation.isGroup && conversation.requestStatus && conversation.requestStatus !== "accepted") {
      return toast.info("Calling is disabled until the message request is accepted.");
    }
    const targetUsers = (conversation.participants || []).filter(
      (p) => (p._id || p).toString() !== myId
    );
    if (targetUsers.length === 0) {
      return toast.info("No other participants in this chat to call.");
    }
    startCall?.({
      targetUsers,
      conversationId: conversation._id,
      callType,
      isGroupCall: conversation.isGroup,
    });
  };

  const handlePref = async (action, label) => {
    try {
      const { data } = await api.patch(`/users/chat-preferences/${conversation._id}`, { action });
      updateUserPreferences(data);
      if (label) toast.success(label);
    } catch {
      toast.error("Failed to update setting");
    }
  };

  return (
    <header className="flex h-[60px] shrink-0 items-center justify-between border-b border-wa-border bg-wa-header px-3 pt-safe select-none">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <button
          type="button"
          onClick={() => selectConversation(null)}
          className="flex md:hidden size-9 shrink-0 items-center justify-center rounded-full text-wa-icon hover:bg-wa-hover"
        >
          <IoArrowBack className="size-5" />
        </button>

        <button
          type="button"
          onClick={() => openDrawer(conversation.isGroup ? "group" : "contact")}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1 text-left transition cursor-pointer"
        >
          <UserAvatar
            src={display.avatar}
            name={display.name}
            isGroup={conversation.isGroup}
            isOnline={display.isOnline}
            size="md"
          />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[16px] font-medium leading-tight text-wa-text">
              {display.name}
            </h2>
            {subtitle && (
              <p
                className={`truncate text-[12.5px] leading-tight mt-0.5 ${
                  typingUsers.length > 0 || display.isOnline
                    ? "text-wa-teal"
                    : "text-wa-text-secondary"
                }`}
              >
                {subtitle}
              </p>
            )}
          </div>
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-0.5 md:gap-1">
        <button
          type="button"
          onClick={() => handleCall("video")}
          title="Video call"
          className="flex size-9 items-center justify-center rounded-full text-wa-icon transition hover:bg-wa-hover hover:text-wa-text cursor-pointer"
        >
          <IoVideocamOutline className="size-[22px]" />
        </button>
        <button
          type="button"
          onClick={() => handleCall("voice")}
          title="Voice call"
          className="flex size-9 items-center justify-center rounded-full text-wa-icon transition hover:bg-wa-hover hover:text-wa-text cursor-pointer"
        >
          <IoCallOutline className="size-5" />
        </button>
        <button
          type="button"
          onClick={() => openDrawer("search")}
          title="Search messages"
          className="hidden md:flex size-9 items-center justify-center rounded-full text-wa-icon transition hover:bg-wa-hover hover:text-wa-text cursor-pointer"
        >
          <IoSearch className="size-5" />
        </button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              title="More options"
              className="flex size-9 items-center justify-center rounded-full text-wa-icon transition hover:bg-wa-hover hover:text-wa-text cursor-pointer"
            >
              <IoEllipsisVertical className="size-5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => openDrawer(conversation.isGroup ? "group" : "contact")}>
              {conversation.isGroup ? "Group info" : "Contact info"}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => openDrawer("search")}>
              Search messages
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => openDrawer("starred")}>
              Starred messages
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => handlePref(isMuted ? "unmute" : "mute", isMuted ? "Unmuted" : "Muted")}
            >
              {isMuted ? "Unmute notifications" : "Mute notifications"}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => handlePref(isPinned ? "unpin" : "pin", isPinned ? "Unpinned" : "Pinned")}
            >
              {isPinned ? "Unpin chat" : "Pin chat"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onClearChatRequest}>Clear chat</DropdownMenuItem>
            <DropdownMenuItem destructive onClick={onDeleteChatRequest}>
              {conversation.isGroup ? "Exit / Delete group" : "Delete chat"}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => selectConversation(null)}>Close chat</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
