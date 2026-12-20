import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import EmojiPicker, { Emoji, EmojiStyle, SuggestionMode } from "emoji-picker-react";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";
import { useUIStore } from "@/store/useUIStore";
import { MessageTicks } from "@/components/common/MessageTicks";
import { LinkPreviewText } from "./LinkPreviewText";
import { VoiceNotePlayer } from "./VoiceNotePlayer";
import { ReactionsPopover } from "./ReactionsPopover";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  formatMessageTime,
  formatFileSize,
  isMessageWithinEditWindow,
} from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { api } from "@/services/api";
import { toast } from "@/store/useToastStore";
import {
  BsChevronDown,
  BsReply,
  BsStarFill,
  BsEmojiSmile,
} from "react-icons/bs";
import {
  IoDocumentTextOutline,
  IoDownloadOutline,
  IoArrowRedoOutline,
  IoCopyOutline,
  IoPencilOutline,
  IoTrashOutline,
  IoInformationCircleOutline,
  IoStarOutline,
  IoAdd,
} from "react-icons/io5";
import { MdBlock } from "react-icons/md";
import { RiNumber1 } from "react-icons/ri";

const QUICK_REACTIONS = [
  { emoji: "👍", unified: "1f44d" },
  { emoji: "❤️", unified: "2764-fe0f" },
  { emoji: "😂", unified: "1f602" },
  { emoji: "😮", unified: "1f62e" },
  { emoji: "😢", unified: "1f622" },
  { emoji: "🙏", unified: "1f64f" },
];

function computePopoverPos(anchorEl, popW, popH) {
  const pad = 12;
  const headerBottom = 68;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (!anchorEl) {
    return {
      top: Math.max(headerBottom, (vh - popH) / 2),
      left: Math.max(pad, (vw - popW) / 2),
    };
  }
  const rect = anchorEl.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    return {
      top: Math.max(headerBottom, (vh - popH) / 2),
      left: Math.max(pad, (vw - popW) / 2),
    };
  }

  let left = rect.left + rect.width / 2 - popW / 2;
  left = Math.max(pad, Math.min(left, vw - popW - pad));

  let top = rect.top - popH - 8;
  if (top < headerBottom) {
    top = Math.min(rect.bottom + 8, vh - popH - pad);
  }
  top = Math.max(pad, top);

  return { top, left };
}

export function MessageBubble({
  message,
  conversation,
  showTail = true,
  onJumpToMessage,
  onDeleteRequest,
}) {
  const user = useAuthStore((s) => s.user);
  const myId = user?._id?.toString();
  const theme = useUIStore((s) => s.theme);
  const openDrawer = useUIStore((s) => s.openDrawer);
  const setForwardMessageTarget = useUIStore((s) => s.setForwardMessageTarget);
  const setLightboxMedia = useUIStore((s) => s.setLightboxMedia);
  const setViewOnceTarget = useUIStore((s) => s.setViewOnceTarget);
  const highlightMessageId = useUIStore((s) => s.highlightMessageId);

  const setReplyingTo = useChatStore((s) => s.setReplyingTo);
  const setEditingMessage = useChatStore((s) => s.setEditingMessage);
  const toggleStarLocal = useChatStore((s) => s.toggleStarLocal);

  const [menuOpen, setMenuOpen] = useState(false);
  const [quickReactOpen, setQuickReactOpen] = useState(false);
  const [fullEmojiOpen, setFullEmojiOpen] = useState(false);
  const [reactionsModalOpen, setReactionsModalOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState({ top: 80, left: 16 });
  const longPressTimer = useRef(null);
  const reactContainerRef = useRef(null);
  const reactPopoverRef = useRef(null);
  const skipFocusRestoreRef = useRef(false);

  const openQuickReact = () => {
    setPopoverPos(computePopoverPos(reactContainerRef.current, 296, 48));
    setFullEmojiOpen(false);
    setQuickReactOpen(true);
  };

  const openFullEmoji = () => {
    const pickerW = Math.min(320, window.innerWidth - 24);
    const pickerH = Math.min(360, window.innerHeight - 96);
    setPopoverPos(computePopoverPos(reactContainerRef.current, pickerW, pickerH));
    setQuickReactOpen(false);
    setFullEmojiOpen(true);
  };

  useEffect(() => {
    if (!quickReactOpen && !fullEmojiOpen) return;

    const handleOutsideClick = (e) => {
      if (
        !reactContainerRef.current?.contains(e.target) &&
        !reactPopoverRef.current?.contains(e.target)
      ) {
        setQuickReactOpen(false);
        setFullEmojiOpen(false);
      }
    };

    const handleEscape = (e) => {
      if (e.key === "Escape") {
        setQuickReactOpen(false);
        setFullEmojiOpen(false);
      }
    };

    const handleScrollOrResize = (e) => {
      // Allow scrolling inside the emoji picker itself
      if (e.type === "scroll" && reactPopoverRef.current?.contains(e.target)) return;
      setQuickReactOpen(false);
      setFullEmojiOpen(false);
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [quickReactOpen, fullEmojiOpen]);

  const convId = (message.conversationId?._id || message.conversationId || "").toString();
  const senderId = (message.senderId?._id || message.senderId || "").toString();
  const isMine = senderId === myId;
  const isStarred = (message.starredBy || []).some((id) => (id?._id || id)?.toString() === myId);
  const isGroup = Boolean(conversation?.isGroup);
  const canEdit = isMine && isMessageWithinEditWindow(message);

  // System event message (e.g., "You added Alex", "Sam left")
  if (message.type === "system") {
    return (
      <div className="my-2 flex justify-center px-4">
        <span className="rounded-lg bg-wa-system-bg/95 px-3 py-1 text-center text-[12px] text-wa-text-secondary shadow-sm">
          {message.text}
        </span>
      </div>
    );
  }

  // Group reactions by emoji
  const groupedReactions = (message.reactions || []).reduce((acc, r) => {
    acc[r.emoji] = (acc[r.emoji] || 0) + 1;
    return acc;
  }, {});
  const reactionEntries = Object.entries(groupedReactions);

  const handleReact = async (emoji) => {
    setQuickReactOpen(false);
    setFullEmojiOpen(false);
    try {
      const { data } = await api.post(`/messages/${message._id}/react`, { emoji });
      useChatStore.getState().updateMessageReactions({
        messageId: message._id,
        conversationId: convId,
        reactions: data.reactions,
      });
    } catch {
      toast.error("Could not add reaction");
    }
  };

  const handleToggleStar = async () => {
    try {
      const { data } = await api.post(`/messages/${message._id}/star`);
      toggleStarLocal(convId, message._id, data.isStarred);
      toast.success(data.isStarred ? "Message starred" : "Message unstarred");
    } catch {
      toast.error("Failed to update star status");
    }
  };

  const handleCopy = () => {
    if (message.text) {
      navigator.clipboard?.writeText(message.text);
      toast.success("Message copied");
    }
  };

  // Mobile long-press to open message menu
  const handleTouchStart = () => {
    longPressTimer.current = setTimeout(() => setMenuOpen(true), 500);
  };
  const handleTouchEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const isViewOnceOpenedByMe =
    message.viewOnceOpened ||
    (message.viewedBy || []).some((v) => {
      const vid = (v.userId?._id || v.userId || "").toString();
      return vid === myId || vid === "me";
    });

  const isHighlighted = highlightMessageId === message._id;
  const isMediaOnly =
    !message.isDeletedForEveryone &&
    !message.isViewOnce &&
    (message.type === "image" || message.type === "video") &&
    Boolean(message.mediaUrl) &&
    !message.text &&
    !message.replyTo &&
    !message.statusQuote &&
    !message.isForwarded &&
    !(isGroup && !isMine && showTail);

  const hasInlineTextMeta = Boolean(
    !message.isDeletedForEveryone && !message.isViewOnce && message.text
  );

  const metaContent = (
    <>
      {isStarred && !message.isDeletedForEveryone && <BsStarFill className="size-2.5 shrink-0" />}
      {message.isEdited && !message.isDeletedForEveryone && <span>Edited</span>}
      <span>{formatMessageTime(message.createdAt)}</span>
      {isMine && !message.isDeletedForEveryone && (
        <MessageTicks
          status={message.status}
          className={
            isMediaOnly && message.type === "image" && message.status !== "read"
              ? "text-white/90"
              : undefined
          }
        />
      )}
    </>
  );

  return (
    <div
      id={`msg-${message._id}`}
      className={cn(
        "group relative flex w-full px-3 md:px-[5%] lg:px-[7%] transition-colors",
        showTail ? "mt-2.5" : "mt-[3px]",
        isMine ? "justify-end" : "justify-start",
        isHighlighted && "wa-highlight-flash",
        reactionEntries.length > 0 && "mb-3.5"
      )}
    >
      {/* Outside hover action controls (emoji reaction + options menu) */}
      <div
        className={cn(
          "flex items-center gap-1 self-center max-md:w-0 max-md:overflow-visible max-md:mx-0 md:mx-1.5 md:opacity-0 transition-opacity md:group-hover:opacity-100",
          isMine ? "order-first flex-row-reverse" : "order-last flex-row",
          (quickReactOpen || fullEmojiOpen || menuOpen) && "md:opacity-100"
        )}
      >
        {!message.isDeletedForEveryone && (
          <div ref={reactContainerRef} className="relative hidden md:block">
            <button
              type="button"
              onClick={() => {
                if (quickReactOpen || fullEmojiOpen) {
                  setQuickReactOpen(false);
                  setFullEmojiOpen(false);
                } else {
                  openQuickReact();
                }
              }}
              className="flex size-7 items-center justify-center rounded-full bg-wa-panel/90 text-wa-icon shadow-sm ring-1 ring-black/5 dark:ring-white/[0.06] transition hover:bg-wa-panel hover:text-wa-text cursor-pointer"
              title="React"
            >
              <BsEmojiSmile className="size-4" />
            </button>
          </div>
        )}

        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className={cn(
                "flex items-center justify-center rounded-full bg-wa-panel/90 text-wa-icon shadow-sm ring-1 ring-black/5 dark:ring-white/[0.06] transition hover:bg-wa-panel hover:text-wa-text cursor-pointer",
                "max-md:size-0 max-md:opacity-0 max-md:pointer-events-none md:size-7"
              )}
              title="Message options"
            >
              <BsChevronDown className="size-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align={isMine ? "end" : "start"}
            className="min-w-[175px]"
            onCloseAutoFocus={(e) => {
              if (skipFocusRestoreRef.current) {
                e.preventDefault();
                skipFocusRestoreRef.current = false;
              }
            }}
          >
            {!message.isDeletedForEveryone && (
              <>
                <DropdownMenuItem
                  onClick={() => {
                    skipFocusRestoreRef.current = true;
                    setReplyingTo(message);
                  }}
                >
                  <BsReply className="size-4" /> Reply
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => openQuickReact()}>
                  <BsEmojiSmile className="size-4" /> React
                </DropdownMenuItem>
                {message.type === "text" && (
                  <DropdownMenuItem onClick={handleCopy}>
                    <IoCopyOutline className="size-4" /> Copy text
                  </DropdownMenuItem>
                )}
                {!message.isViewOnce && (
                  <DropdownMenuItem onClick={() => setForwardMessageTarget(message)}>
                    <IoArrowRedoOutline className="size-4" /> Forward
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={handleToggleStar}>
                  {isStarred ? (
                    <>
                      <BsStarFill className="size-3.5 text-amber-400" /> Unstar
                    </>
                  ) : (
                    <>
                      <IoStarOutline className="size-4" /> Star
                    </>
                  )}
                </DropdownMenuItem>
                {canEdit && (
                  <DropdownMenuItem
                    onClick={() => {
                      skipFocusRestoreRef.current = true;
                      setEditingMessage(message);
                    }}
                  >
                    <IoPencilOutline className="size-4" /> Edit
                  </DropdownMenuItem>
                )}
                {isMine && (
                  <DropdownMenuItem onClick={() => openDrawer("message-info", message)}>
                    <IoInformationCircleOutline className="size-4" /> Message info
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem destructive onClick={() => onDeleteRequest(message)}>
              <IoTrashOutline className="size-4" /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Bubble */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchMove={handleTouchEnd}
        className={cn(
          "relative max-w-[85%] md:max-w-[65%] rounded-[12px] text-wa-text shadow-[0_1px_2px_rgba(11,20,26,0.14)]",
          isMediaOnly ? "p-[3px]" : "px-2.5 py-[6px]",
          isMine ? "bg-wa-bubble-out wa-bubble-elevated-out" : "bg-wa-bubble-in wa-bubble-elevated-in",
          showTail && (isMine ? "rounded-tr-none wa-tail-out" : "rounded-tl-none wa-tail-in")
        )}
      >

        {/* Sender name in group chat */}
        {isGroup && !isMine && showTail && !message.isDeletedForEveryone && (
          <p className="mb-0.5 text-[12.5px] font-semibold text-wa-teal">
            {message.senderId?.name || "Member"}
          </p>
        )}

        {/* Forwarded indicator */}
        {message.isForwarded && !message.isDeletedForEveryone && (
          <div className="mb-0.5 flex items-center gap-1 text-[11.5px] italic text-wa-bubble-meta">
            <IoArrowRedoOutline className="size-3" />
            <span>Forwarded</span>
          </div>
        )}

        {/* Quoted status reply */}
        {message.statusQuote && !message.isDeletedForEveryone && (
          <div className="mb-1.5 flex items-center gap-2 rounded-md border-l-4 border-l-wa-teal bg-black/10 p-2 text-xs">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-wa-teal">
                {message.statusQuote.ownerId?._id === myId
                  ? "You"
                  : message.statusQuote.ownerId?.name || "Status"}{" "}
                • Status
              </p>
              <p className="truncate text-wa-bubble-meta">
                {message.statusQuote.type === "text"
                  ? message.statusQuote.content
                  : message.statusQuote.caption ||
                    (message.statusQuote.type === "video" ? "Video status" : "Photo status")}
              </p>
            </div>
            {message.statusQuote.mediaUrl && message.statusQuote.type === "image" && (
              <img
                src={message.statusQuote.mediaUrl}
                alt="Status"
                className="size-10 rounded object-cover"
              />
            )}
          </div>
        )}

        {/* Quoted reply message */}
        {message.replyTo && !message.isDeletedForEveryone && (
          <button
            type="button"
            onClick={() => onJumpToMessage?.(message.replyTo._id)}
            className="mb-1.5 flex w-full flex-col rounded-md border-l-4 border-l-wa-teal bg-black/10 px-2.5 py-1.5 text-left transition hover:bg-black/15 cursor-pointer"
          >
            <span className="text-[12px] font-semibold text-wa-teal">
              {(message.replyTo.senderId?._id || message.replyTo.senderId)?.toString() === myId
                ? "You"
                : message.replyTo.senderId?.name || "User"}
            </span>
            <span className="truncate text-[12.5px] text-wa-bubble-meta">
              {message.replyTo.isDeletedForEveryone
                ? "This message was deleted"
                : message.replyTo.isViewOnce
                ? "View once media"
                : message.replyTo.text ||
                  (message.replyTo.type === "image"
                    ? "📷 Photo"
                    : message.replyTo.type === "video"
                    ? "🎥 Video"
                    : message.replyTo.type === "audio"
                    ? "🎤 Voice message"
                    : `📄 ${message.replyTo.fileName || "Document"}`)}
            </span>
          </button>
        )}

        {/* Body */}
        {message.isDeletedForEveryone ? (
          <div className="flex flex-wrap items-end justify-end gap-x-2.5 gap-y-0.5">
            <div className="flex items-center gap-1.5 text-[13.5px] italic text-wa-bubble-meta">
              <MdBlock className="size-4 shrink-0" />
              <span>
                {isMine ? "You deleted this message" : "This message was deleted"}
              </span>
            </div>
            <div className="flex items-center gap-1 whitespace-nowrap text-[11px] leading-none text-wa-bubble-meta select-none pb-[1px]">
              {metaContent}
            </div>
          </div>
        ) : message.isViewOnce ? (
          <div className="flex items-end justify-between gap-3">
            <button
              type="button"
              disabled={isMine || isViewOnceOpenedByMe}
              onClick={() => !isMine && !isViewOnceOpenedByMe && setViewOnceTarget(message)}
              className={cn(
                "flex min-w-[140px] items-center gap-2.5 rounded-md py-0.5 text-left",
                !isMine && !isViewOnceOpenedByMe && "cursor-pointer hover:opacity-90"
              )}
            >
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full border-2 text-xs",
                  isMine || isViewOnceOpenedByMe
                    ? "border-dashed border-wa-bubble-meta text-wa-bubble-meta"
                    : "border-wa-teal text-wa-teal"
                )}
              >
                {!isViewOnceOpenedByMe && <RiNumber1 className="size-3.5" />}
              </span>
              <span
                className={cn(
                  "text-[14px]",
                  isViewOnceOpenedByMe ? "italic text-wa-bubble-meta" : "font-medium"
                )}
              >
                {isMine
                  ? message.type === "video"
                    ? "Video"
                    : "Photo"
                  : isViewOnceOpenedByMe
                  ? "Opened"
                  : message.type === "video"
                  ? "Video"
                  : "Photo"}
              </span>
            </button>
            <div className="flex items-center gap-1 whitespace-nowrap text-[11px] leading-none text-wa-bubble-meta select-none pb-[1px]">
              {metaContent}
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            {message.type === "image" && message.mediaUrl && (
              <div
                onClick={() =>
                  setLightboxMedia({
                    url: message.mediaUrl,
                    type: "image",
                    caption: message.text,
                    fileName: message.fileName,
                  })
                }
                className="relative overflow-hidden rounded-[9px] cursor-pointer"
              >
                <img
                  src={message.mediaUrl}
                  alt={message.text || "Shared image"}
                  className="max-h-[340px] max-w-[300px] w-full object-cover transition hover:opacity-95"
                  loading="lazy"
                />
                {isMediaOnly && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/60 to-transparent" />
                )}
              </div>
            )}

            {message.type === "video" && message.mediaUrl && (
              <div className="overflow-hidden rounded-[9px]">
                <video
                  src={message.mediaUrl}
                  controls
                  preload="metadata"
                  className="max-h-[320px] max-w-[300px] w-full rounded-[9px] bg-black"
                />
              </div>
            )}

            {message.type === "audio" && message.mediaUrl && (
              <VoiceNotePlayer
                src={message.mediaUrl}
                duration={message.duration}
                waveform={message.waveform}
                isMine={isMine}
              />
            )}

            {message.type === "document" && (
              <a
                href={message.mediaUrl}
                target="_blank"
                rel="noopener noreferrer"
                download={message.fileName || "document"}
                className="flex min-w-[220px] items-center gap-3 rounded-md bg-black/10 p-2.5 transition hover:bg-black/15"
              >
                <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-wa-teal/20 text-wa-teal">
                  <IoDocumentTextOutline className="size-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-medium text-wa-text">
                    {message.fileName || "Document"}
                  </p>
                  <p className="text-[11px] text-wa-bubble-meta">
                    {formatFileSize(message.fileSize)}
                  </p>
                </div>
                <IoDownloadOutline className="size-5 shrink-0 text-wa-icon" />
              </a>
            )}

            {message.text && (
              <LinkPreviewText
                text={message.text}
                isMine={isMine}
                inlineMeta={hasInlineTextMeta ? metaContent : null}
              />
            )}
          </div>
        )}

        {/* Timestamp, Edited, Star, Ticks */}
        {!message.isDeletedForEveryone && !message.isViewOnce && (
          <div
            className={cn(
              "flex items-center gap-1 whitespace-nowrap text-[11px] leading-none select-none",
              hasInlineTextMeta
                ? "absolute bottom-[6px] right-[9px] text-wa-bubble-meta"
                : isMediaOnly && message.type === "image"
                ? "absolute bottom-2 right-2.5 z-10 text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]"
                : isMediaOnly && message.type === "video"
                ? "justify-end px-2 pb-1 pt-1 text-wa-bubble-meta"
                : "mt-0.5 justify-end text-wa-bubble-meta"
            )}
          >
            {metaContent}
          </div>
        )}

        {/* Aggregated emoji reaction pills */}
        {reactionEntries.length > 0 && !message.isDeletedForEveryone && (
          <button
            type="button"
            onClick={() => setReactionsModalOpen(true)}
            className={cn(
              "absolute -bottom-3.5 z-10 flex items-center gap-1 rounded-full border border-wa-border bg-wa-panel px-1.5 py-0.5 text-[12px] shadow-md hover:scale-105 transition cursor-pointer",
              isMine ? "right-2" : "left-2"
            )}
          >
            {reactionEntries.slice(0, 3).map(([emoji]) => (
              <span key={emoji}>{emoji}</span>
            ))}
            {message.reactions.length > 1 && (
              <span className="pr-0.5 text-[11px] text-wa-text-secondary">
                {message.reactions.length}
              </span>
            )}
          </button>
        )}
      </div>

      <ReactionsPopover
        open={reactionsModalOpen}
        onOpenChange={setReactionsModalOpen}
        reactions={message.reactions}
        onRemove={handleReact}
      />

      {quickReactOpen &&
        createPortal(
          <div
            ref={reactPopoverRef}
            style={{ top: `${popoverPos.top}px`, left: `${popoverPos.left}px` }}
            className="fixed z-50 flex w-max shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-wa-border bg-wa-panel px-2 py-1 shadow-2xl"
          >
            {QUICK_REACTIONS.map((item) => (
              <button
                key={item.emoji}
                type="button"
                onClick={() => handleReact(item.emoji)}
                className="flex size-9 shrink-0 items-center justify-center rounded-full transition-transform hover:scale-125 hover:bg-wa-hover cursor-pointer"
              >
                <span className="flex size-[24px] shrink-0 items-center justify-center">
                  <Emoji unified={item.unified} emojiStyle={EmojiStyle.APPLE} size={24} />
                </span>
              </button>
            ))}
            <button
              type="button"
              onClick={openFullEmoji}
              className="ml-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-wa-search text-wa-icon hover:text-wa-text cursor-pointer"
              title="More emojis"
            >
              <IoAdd className="size-4" />
            </button>
          </div>,
          document.body
        )}

      {fullEmojiOpen &&
        createPortal(
          <div
            ref={reactPopoverRef}
            style={{ top: `${popoverPos.top}px`, left: `${popoverPos.left}px` }}
            className="fixed z-50 overflow-hidden rounded-[14px] shadow-2xl"
          >
            <EmojiPicker
              theme={theme}
              emojiStyle={EmojiStyle.APPLE}
              suggestedEmojisMode={SuggestionMode.RECENT}
              searchPlaceHolder="Search emoji"
              previewConfig={{ showPreview: false }}
              skinTonesDisabled
              lazyLoadEmojis
              height={Math.min(360, window.innerHeight - 96)}
              width={Math.min(320, window.innerWidth - 24)}
              onEmojiClick={(e) => handleReact(e.emoji)}
            />
          </div>,
          document.body
        )}
    </div>
  );
}
