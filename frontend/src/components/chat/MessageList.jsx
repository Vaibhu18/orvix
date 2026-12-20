import React, { useRef, useEffect, useLayoutEffect, useState } from "react";
import { useChatStore } from "@/store/useChatStore";
import { useUIStore } from "@/store/useUIStore";
import { MessageBubble } from "./MessageBubble";
import { formatDateSeparator, isSameDay } from "@/lib/formatters";
import { BsChevronDown } from "react-icons/bs";

export function MessageList({ conversation, messages, onDeleteRequest }) {
  const containerRef = useRef(null);
  const contentRef = useRef(null);
  const bottomRef = useRef(null);
  const hasMore = useChatStore((s) => s.hasMoreByConv[conversation._id]);
  const loadingMessages = useChatStore((s) => s.loadingMessages);
  const fetchMessages = useChatStore((s) => s.fetchMessages);
  const setHighlightMessageId = useUIStore((s) => s.setHighlightMessageId);
  const highlightMessageId = useUIStore((s) => s.highlightMessageId);

  const [readyConvId, setReadyConvId] = useState(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [unseenCount, setUnseenCount] = useState(0);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const prevLenRef = useRef(0);
  const prevConvIdRef = useRef(conversation._id);
  const isNearBottomRef = useRef(true);
  const isLoadingOlderRef = useRef(false);

  const isReady = readyConvId === conversation._id && !loadingMessages;

  const snapToBottom = () => {
    const el = containerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  };

  const scrollToBottom = (behavior = "smooth") => {
    if (behavior === "auto") {
      snapToBottom();
    } else {
      bottomRef.current?.scrollIntoView({ behavior });
    }
    isNearBottomRef.current = true;
    setShowScrollBtn(false);
    setUnseenCount(0);
  };

  // Position synchronously BEFORE paint when opening/switching a chat or after initial fetch finishes
  useLayoutEffect(() => {
    if (prevConvIdRef.current !== conversation._id) {
      prevConvIdRef.current = conversation._id;
      isNearBottomRef.current = true;
      isLoadingOlderRef.current = false;
      setLoadingOlder(false);
      setShowScrollBtn(false);
      setUnseenCount(0);
    }

    if (loadingMessages) return;

    if (readyConvId !== conversation._id) {
      const targetEl = highlightMessageId
        ? document.getElementById(`msg-${highlightMessageId}`)
        : null;

      if (targetEl) {
        targetEl.scrollIntoView({ behavior: "instant", block: "center" });
        const el = containerRef.current;
        const nearBottom = el ? el.scrollHeight - el.scrollTop - el.clientHeight < 120 : true;
        isNearBottomRef.current = nearBottom;
        setShowScrollBtn(!nearBottom);
      } else {
        snapToBottom();
        isNearBottomRef.current = true;
        setShowScrollBtn(false);
      }

      prevLenRef.current = messages.length;
      setUnseenCount(0);
      setReadyConvId(conversation._id);
    }
  }, [conversation._id, loadingMessages, messages.length, readyConvId, highlightMessageId]);

  // Keep snapped instantaneously to the bottom while images/media finish loading after initial open
  useEffect(() => {
    const contentEl = contentRef.current;
    if (!isReady || !contentEl || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      if (!isNearBottomRef.current || isLoadingOlderRef.current) return;
      snapToBottom();
    });

    observer.observe(contentEl);
    return () => observer.disconnect();
  }, [isReady, conversation._id]);

  // Handle subsequent new messages arriving after the chat is already open & positioned
  useEffect(() => {
    if (!isReady || prevConvIdRef.current !== conversation._id) return;
    if (isLoadingOlderRef.current) {
      prevLenRef.current = messages.length;
      return;
    }

    if (messages.length > prevLenRef.current) {
      const delta = messages.length - prevLenRef.current;
      if (isNearBottomRef.current) {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      } else {
        setUnseenCount((c) => c + delta);
      }
    }
    prevLenRef.current = messages.length;
  }, [messages.length, isReady, conversation._id]);

  // Jump to highlighted message from search/starred drawer once chat is ready
  useEffect(() => {
    if (!highlightMessageId || !isReady) return;
    const el = document.getElementById(`msg-${highlightMessageId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightMessageId, isReady]);

  const handleScroll = async () => {
    const el = containerRef.current;
    if (!el || !isReady) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 120;
    isNearBottomRef.current = nearBottom;
    setShowScrollBtn(!nearBottom);
    if (nearBottom) setUnseenCount(0);

    // Load older messages when scrolling to top
    if (el.scrollTop < 60 && hasMore && !loadingOlder && !isLoadingOlderRef.current) {
      const firstMsg = messages[0];
      if (!firstMsg) return;
      const activeIdAtStart = conversation._id;
      const prevScrollHeight = el.scrollHeight;
      isLoadingOlderRef.current = true;
      setLoadingOlder(true);
      try {
        await fetchMessages(activeIdAtStart, firstMsg.createdAt);
      } finally {
        if (prevConvIdRef.current === activeIdAtStart) {
          setLoadingOlder(false);
          requestAnimationFrame(() => {
            if (containerRef.current && prevConvIdRef.current === activeIdAtStart) {
              containerRef.current.scrollTop = containerRef.current.scrollHeight - prevScrollHeight;
            }
            if (prevConvIdRef.current === activeIdAtStart) {
              isLoadingOlderRef.current = false;
            }
          });
        }
      }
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
      {/* Centered loader shown until messages are fetched and positioned directly at the bottom */}
      {!isReady && (
        <div className="absolute inset-0 z-20 flex items-center justify-center">
          <div className="flex size-11 items-center justify-center rounded-full bg-wa-panel/85 shadow-md backdrop-blur-md dark:border dark:border-white/[0.08]">
            <div className="size-6 animate-spin rounded-full border-[2.5px] border-wa-teal/25 border-t-wa-teal" />
          </div>
        </div>
      )}

      <div
        ref={containerRef}
        onScroll={handleScroll}
        className={`relative z-10 flex h-full flex-col overflow-y-auto py-3 wa-scrollbar ${
          isReady ? "visible" : "invisible"
        }`}
      >
        <div ref={contentRef} className="flex flex-1 flex-col">
          {loadingOlder && (
            <div className="flex justify-center py-2">
              <div className="size-5 animate-spin rounded-full border-2 border-wa-teal border-t-transparent" />
            </div>
          )}

          {!loadingMessages && messages.length === 0 ? (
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
      </div>

      {/* Scroll to bottom button */}
      {isReady && showScrollBtn && (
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
