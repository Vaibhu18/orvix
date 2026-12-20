import React, { useRef, useEffect, useState } from "react";
import { useChatStore } from "@/store/useChatStore";
import { useUIStore } from "@/store/useUIStore";
import { MessageBubble } from "./MessageBubble";
import { formatDateSeparator, isSameDay } from "@/lib/formatters";
import { BsChevronDown } from "react-icons/bs";

export function MessageList({ conversation, messages, onDeleteRequest }) {
  const containerRef = useRef(null);
  const bottomRef = useRef(null);
  const hasMore = useChatStore((s) => s.hasMoreByConv[conversation._id]);
  const loadingMessages = useChatStore((s) => s.loadingMessages);
  const fetchMessages = useChatStore((s) => s.fetchMessages);
  const setHighlightMessageId = useUIStore((s) => s.setHighlightMessageId);
  const highlightMessageId = useUIStore((s) => s.highlightMessageId);

  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [unseenCount, setUnseenCount] = useState(0);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const prevLenRef = useRef(messages.length);
  const isNearBottomRef = useRef(true);

  const scrollToBottom = (behavior = "smooth") => {
    bottomRef.current?.scrollIntoView({ behavior });
    setUnseenCount(0);
  };

  // Scroll to bottom on conversation change
  useEffect(() => {
    prevLenRef.current = messages.length;
    setUnseenCount(0);
    setTimeout(() => scrollToBottom("auto"), 40);
  }, [conversation._id]);

  // Handle new messages arriving
  useEffect(() => {
    if (messages.length > prevLenRef.current) {
      if (isNearBottomRef.current) {
        setTimeout(() => scrollToBottom("smooth"), 30);
      } else {
        setUnseenCount((c) => c + (messages.length - prevLenRef.current));
      }
    }
    prevLenRef.current = messages.length;
  }, [messages.length]);

  // Jump to highlighted message from search/starred drawer
  useEffect(() => {
    if (highlightMessageId) {
      const el = document.getElementById(`msg-${highlightMessageId}`);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightMessageId]);

  const handleScroll = async () => {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 120;
    isNearBottomRef.current = nearBottom;
    setShowScrollBtn(!nearBottom);
    if (nearBottom) setUnseenCount(0);

    // Load older messages when scrolling to top
    if (el.scrollTop < 60 && hasMore && !loadingOlder) {
      const firstMsg = messages[0];
      if (!firstMsg) return;
      const prevScrollHeight = el.scrollHeight;
      setLoadingOlder(true);
      await fetchMessages(conversation._id, firstMsg.createdAt);
      setLoadingOlder(false);
      requestAnimationFrame(() => {
        if (containerRef.current) {
          containerRef.current.scrollTop = containerRef.current.scrollHeight - prevScrollHeight;
        }
      });
    }
  };

  const handleJumpToMessage = (messageId) => {
    const el = document.getElementById(`msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightMessageId(messageId);
    }
  };

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="relative z-10 flex h-full flex-col overflow-y-auto py-3 wa-scrollbar"
      >
        {loadingOlder && (
          <div className="flex justify-center py-2">
            <div className="size-5 animate-spin rounded-full border-2 border-wa-teal border-t-transparent" />
          </div>
        )}

        {loadingMessages ? (
          <div className="flex flex-1 items-center justify-center">
            <div className="size-7 animate-spin rounded-full border-2 border-wa-teal border-t-transparent" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <span className="rounded-lg bg-wa-system-bg/95 px-4 py-2 text-center text-xs text-wa-text-secondary shadow-sm">
              No messages yet. Say hello to start the conversation!
            </span>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const prev = messages[idx - 1];
            const showDateSep = !prev || !isSameDay(prev.createdAt, msg.createdAt);
            const prevSender = (prev?.senderId?._id || prev?.senderId)?.toString();
            const curSender = (msg.senderId?._id || msg.senderId)?.toString();
            const showTail = showDateSep || prev?.type === "system" || prevSender !== curSender;

            return (
              <React.Fragment key={msg._id}>
                {showDateSep && (
                  <div className="my-3 flex justify-center">
                    <span className="rounded-full bg-wa-system-bg px-3.5 py-1 text-[11px] font-medium tracking-wide text-wa-text-secondary shadow-sm backdrop-blur-md dark:border dark:border-white/[0.08] select-none">
                      {formatDateSeparator(msg.createdAt)}
                    </span>
                  </div>
                )}
                <MessageBubble
                  message={msg}
                  conversation={conversation}
                  showTail={showTail}
                  onJumpToMessage={handleJumpToMessage}
                  onDeleteRequest={onDeleteRequest}
                />
              </React.Fragment>
            );
          })
        )}

        <div ref={bottomRef} className="h-1 shrink-0" />
      </div>

      {/* Scroll to bottom button */}
      {showScrollBtn && (
        <button
          type="button"
          onClick={() => scrollToBottom("smooth")}
          className="absolute bottom-4 right-5 z-20 flex size-10 items-center justify-center rounded-full bg-wa-panel text-wa-icon shadow-lg border border-wa-border transition hover:text-wa-text cursor-pointer"
          title="Scroll to bottom"
        >
          <BsChevronDown className="size-5" />
          {unseenCount > 0 && (
            <span className="absolute -right-1 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-wa-teal px-1 text-[10px] font-semibold text-white">
              {unseenCount}
            </span>
          )}
        </button>
      )}
    </div>
  );
}
