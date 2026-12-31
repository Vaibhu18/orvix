import React from "react";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";
import { UserAvatar } from "@/components/common/UserAvatar";
import { MessageTicks } from "@/components/common/MessageTicks";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  getConversationDisplay,
  formatChatListTime,
  formatDuration,
} from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { BsPinAngleFill, BsVolumeMuteFill, BsChevronDown } from "react-icons/bs";
import {
  IoImageOutline,
  IoVideocamOutline,
  IoMicOutline,
  IoDocumentTextOutline,
} from "react-icons/io5";
import { MdBlock } from "react-icons/md";
import { api } from "@/services/api";
import { toast } from "@/store/useToastStore";

function renderMessagePreview(lastMsg) {
  if (!lastMsg) return null;
  if (lastMsg.isDeletedForEveryone) {
    return (
      <>
        <MdBlock className="size-3.5 shrink-0 opacity-70" />
        <span className="truncate italic">This message was deleted</span>
      </>
    );
  }
  if (lastMsg.type === "system") {
    return <span className="truncate">{lastMsg.text || ""}</span>;
  }
  if (lastMsg.type === "image") {
    return (
      <>
        <IoImageOutline className="size-3.5 shrink-0" />
        <span className="truncate">
          {lastMsg.text || (lastMsg.isViewOnce ? "Photo (View once)" : "Photo")}
        </span>
      </>
    );
  }
  if (lastMsg.type === "video") {
    return (
      <>
        <IoVideocamOutline className="size-3.5 shrink-0" />
        <span className="truncate">
          {lastMsg.text || (lastMsg.isViewOnce ? "Video (View once)" : "Video")}
        </span>
      </>
    );
  }
  if (lastMsg.type === "audio") {
    return (
      <>
        <IoMicOutline className="size-3.5 shrink-0" />
        <span className="truncate">
          Voice message{lastMsg.duration ? ` (${formatDuration(lastMsg.duration)})` : ""}
        </span>
      </>
    );
  }
  if (lastMsg.type === "document") {
    return (
      <>
        <IoDocumentTextOutline className="size-3.5 shrink-0" />
        <span className="truncate">{lastMsg.fileName || "Document"}</span>
      </>
    );
  }
  return <span className="truncate">{lastMsg.text || ""}</span>;
}

const EMPTY_TYPING = [];

export function ChatListItem({ conversation, isActive, onSelect, onDeleteRequest }) {
  const user = useAuthStore((s) => s.user);
  const updateUserPreferences = useAuthStore((s) => s.updateUserPreferences);
  const typingUsers = useChatStore((s) => s.typingByConv[conversation._id]) ?? EMPTY_TYPING;

  const myId = user?._id?.toString();
  const display = getConversationDisplay(conversation, myId);

  const isPinned = (user?.pinnedChats || []).includes(conversation._id);
  const isArchived = (user?.archivedChats || []).includes(conversation._id);
  const isMuted = (user?.mutedChats || []).includes(conversation._id);
  const isFavorite = (user?.favoriteChats || []).includes(conversation._id);
  const isMarkedUnread = (user?.markedUnreadChats || []).includes(conversation._id);

  const lastMsg = conversation.lastMessage;
  const isMyLastMsg = (lastMsg?.senderId?._id || lastMsg?.senderId)?.toString() === myId;
  const unreadCount = conversation.unreadCount || 0;
  const showUnreadBadge = unreadCount > 0 || isMarkedUnread;
  const reqStatus = conversation.isGroup ? "accepted" : conversation.requestStatus || "accepted";
  const requesterId = (conversation.requestedBy?._id || conversation.requestedBy || "").toString();
  const isIncomingRequest = reqStatus === "pending" && requesterId !== myId;
  const isOutgoingRequest = reqStatus === "pending" && requesterId === myId;
  const isDeclinedRequest = reqStatus === "declined";

  const typingText =
    typingUsers.length > 0
      ? conversation.isGroup
        ? `${typingUsers[0].userName?.split(" ")[0] || "Someone"} is typing...`
        : "typing..."
      : null;

  const handlePref = async (action, label) => {
    try {
      const { data } = await api.patch(`/users/chat-preferences/${conversation._id}`, { action });
      updateUserPreferences(data);
      if (label) toast.success(label);
    } catch (err) {
      toast.error(err.userMessage || "Failed to update preference");
    }
  };

  return (
    <div
      onClick={() => onSelect(conversation._id)}
      className={cn(
        "group relative mx-2 my-0.5 flex cursor-pointer items-center gap-3 rounded-[12px] px-2.5 py-2.5 transition-colors select-none",
        isActive ? "bg-wa-active" : "hover:bg-wa-hover"
      )}
    >
      <UserAvatar
        src={display.avatar}
        name={display.name}
        isGroup={conversation.isGroup}
        isOnline={display.isOnline}
        showOnlineDot={!conversation.isGroup}
        size="lg"
      />

      <div className="min-w-0 flex-1 py-0.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="truncate text-[16px] font-medium text-wa-text">{display.name}</h3>
          <span
            className={cn(
              "shrink-0 text-[12px]",
              showUnreadBadge ? "font-medium text-wa-unread" : "text-wa-text-secondary"
            )}
          >
            {formatChatListTime(lastMsg?.createdAt || conversation.lastMessageAt)}
          </span>
        </div>

        <div className="mt-0.5 flex items-center justify-between gap-2">
          <div
            className={cn(
              "flex min-w-0 flex-1 items-center gap-1.5 text-[13.5px] text-wa-text-secondary",
              showUnreadBadge && "font-medium text-wa-text"
            )}
          >
            {typingText ? (
              <span className="truncate font-medium text-[#0088F8] dark:text-[#60a5fa]">{typingText}</span>
            ) : isIncomingRequest ? (
              <span className="truncate font-semibold text-[#0088F8] dark:text-[#60b4ff]">
                Sent you a message request
              </span>
            ) : isOutgoingRequest ? (
              <span className="truncate italic opacity-80">Message request sent</span>
            ) : isDeclinedRequest ? (
              <span className="truncate italic text-wa-danger">Request declined</span>
            ) : lastMsg ? (
              <>
                {isMyLastMsg && lastMsg.type !== "system" && !lastMsg.isDeletedForEveryone && (
                  <MessageTicks status={lastMsg.status} />
                )}
                {conversation.isGroup && lastMsg.type !== "system" && !lastMsg.isDeletedForEveryone && (
                  <span className="shrink-0 font-normal text-wa-text-secondary">
                    ~{isMyLastMsg ? "You" : lastMsg.senderId?.name?.split(" ")[0] || ""}:
                  </span>
                )}
                {renderMessagePreview(lastMsg)}
              </>
            ) : (
              <span className="truncate italic opacity-70">
                {conversation.isGroup ? "Group created" : "Start a conversation"}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isIncomingRequest && (
              <span className="rounded-full bg-[#0088F8]/15 px-2 py-0.5 text-[10.5px] font-semibold text-[#0088F8] dark:text-[#60b4ff]">
                Request
              </span>
            )}
            {isMuted && <BsVolumeMuteFill className="size-3.5 text-wa-text-secondary" />}
            {isPinned && <BsPinAngleFill className="size-3.5 text-wa-text-secondary" />}
            {showUnreadBadge && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full orvix-gradient px-1.5 text-[11px] font-semibold text-white">
                {unreadCount > 0 ? (unreadCount > 99 ? "99+" : unreadCount) : ""}
              </span>
            )}

            <div onClick={(e) => e.stopPropagation()}>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="flex size-5 items-center justify-center rounded-full text-wa-icon opacity-0 transition-opacity hover:text-wa-text group-hover:opacity-100 data-[state=open]:opacity-100"
                    title="Chat options"
                  >
                    <BsChevronDown className="size-3.5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={() => handlePref(isArchived ? "unarchive" : "archive", isArchived ? "Chat unarchived" : "Chat archived")}
                  >
                    {isArchived ? "Unarchive chat" : "Archive chat"}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => handlePref(isMuted ? "unmute" : "mute", isMuted ? "Notifications unmuted" : "Notifications muted")}
                  >
                    {isMuted ? "Unmute notifications" : "Mute notifications"}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => handlePref(isPinned ? "unpin" : "pin", isPinned ? "Chat unpinned" : "Chat pinned")}
                  >
                    {isPinned ? "Unpin chat" : "Pin chat"}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => handlePref(isFavorite ? "unfavorite" : "favorite", isFavorite ? "Removed from favorites" : "Added to favorites")}
                  >
                    {isFavorite ? "Remove from favorites" : "Add to favorites"}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => handlePref(showUnreadBadge ? "markRead" : "markUnread")}
                  >
                    {showUnreadBadge ? "Mark as read" : "Mark as unread"}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem destructive onClick={() => onDeleteRequest(conversation)}>
                    {conversation.isGroup ? "Exit / Delete group" : "Delete chat"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
