import React, { useState, useEffect } from "react";
import { useStatusStore } from "@/store/useStatusStore";
import { useChatStore } from "@/store/useChatStore";
import { useUIStore } from "@/store/useUIStore";
import { UserAvatar } from "@/components/common/UserAvatar";
import { api } from "@/services/api";
import { toast } from "@/store/useToastStore";
import { formatStatusTime } from "@/lib/formatters";
import {
  IoClose,
  IoChevronBack,
  IoChevronForward,
  IoEyeOutline,
  IoTrashOutline,
  IoSend,
} from "react-icons/io5";

const STORY_DURATION_MS = 5000;

export function StatusViewer() {
  const viewingGroup = useStatusStore((s) => s.viewingGroup);
  const closeViewer = useStatusStore((s) => s.closeViewer);
  const markStatusViewedLocal = useStatusStore((s) => s.markStatusViewedLocal);
  const handleStatusDeleted = useStatusStore((s) => s.handleStatusDeleted);
  const myStatuses = useStatusStore((s) => s.myStatuses);

  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [showViewers, setShowViewers] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);

  const statuses = viewingGroup?.isMine ? myStatuses : viewingGroup?.statuses || [];
  const current = statuses[index];

  useEffect(() => {
    setIndex(viewingGroup?.initialIndex || 0);
    setProgress(0);
    setShowViewers(false);
    setReplyText("");
  }, [viewingGroup?.user?._id]);

  // Mark status as viewed when opened
  useEffect(() => {
    if (!current || viewingGroup?.isMine) return;
    api.post(`/statuses/${current._id}/view`).catch(() => {});
    markStatusViewedLocal(current._id);
  }, [current?._id, viewingGroup?.isMine]);

  // Auto-advance segmented progress bar
  useEffect(() => {
    if (!current || paused || showViewers || current.type === "video") return;
    setProgress(0);
    const step = 50;
    const timer = setInterval(() => {
      setProgress((prev) => {
        const next = prev + (step / STORY_DURATION_MS) * 100;
        if (next >= 100) {
          clearInterval(timer);
          if (index < statuses.length - 1) setIndex((i) => i + 1);
          else closeViewer();
          return 100;
        }
        return next;
      });
    }, step);
    return () => clearInterval(timer);
  }, [current?._id, index, statuses.length, paused, showViewers]);

  if (!viewingGroup || !current) return null;

  const goPrev = () => {
    if (index > 0) {
      setIndex(index - 1);
      setProgress(0);
    }
  };

  const goNext = () => {
    if (index < statuses.length - 1) {
      setIndex(index + 1);
      setProgress(0);
    } else {
      closeViewer();
    }
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/statuses/${current._id}`);
      handleStatusDeleted({ statusId: current._id, ownerId: viewingGroup.user._id });
      toast.success("Status deleted");
      if (statuses.length <= 1) closeViewer();
      else setIndex((i) => Math.max(0, i - 1));
    } catch {
      toast.error("Failed to delete status");
    }
  };

  const handleReply = async (e) => {
    e.preventDefault();
    if (!replyText.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      const conv = await useChatStore.getState().startDirectChat(viewingGroup.user._id);
      await useChatStore.getState().sendMessage({
        conversationId: conv._id,
        text: replyText.trim(),
        statusQuote: {
          statusId: current._id,
          type: current.type,
          content: current.content,
          mediaUrl: current.mediaUrl,
          backgroundColor: current.backgroundColor,
          caption: current.caption,
          ownerId: viewingGroup.user._id,
        },
      });
      setReplyText("");
      closeViewer();
      useUIStore.getState().setActiveTab("chats");
      toast.success("Reply sent!");
    } catch {
      toast.error("Could not send reply");
    } finally {
      setSendingReply(false);
    }
  };

  const fontClass =
    current.font === "serif"
      ? "font-serif"
      : current.font === "mono"
      ? "font-mono"
      : "font-sans";

  return (
    <div
      className="fixed inset-0 z-[75] flex flex-col bg-black text-white select-none"
      onMouseDown={() => setPaused(true)}
      onMouseUp={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
    >
      {/* Segmented progress bars */}
      <div className="absolute left-0 right-0 top-0 z-20 mx-auto max-w-2xl px-3 pt-3">
        <div className="flex gap-1.5">
          {statuses.map((st, i) => (
            <div key={st._id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/30">
              <div
                className="h-full bg-white transition-all duration-75"
                style={{
                  width: i < index ? "100%" : i === index ? `${progress}%` : "0%",
                }}
              />
            </div>
          ))}
        </div>

        {/* Viewer header */}
        <div
          className="mt-3 flex items-center justify-between"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-3">
            <UserAvatar
              src={viewingGroup.user.avatar}
              name={viewingGroup.user.name}
              size="md"
            />
            <div>
              <p className="text-sm font-medium">
                {viewingGroup.isMine ? "My status" : viewingGroup.user.name}
              </p>
              <p className="text-xs text-white/70">{formatStatusTime(current.createdAt)}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {viewingGroup.isMine && (
              <button
                type="button"
                onClick={handleDelete}
                className="rounded-full p-2 text-white/80 hover:bg-white/15 hover:text-rose-400 cursor-pointer"
                title="Delete status"
              >
                <IoTrashOutline className="size-5" />
              </button>
            )}
            <button
              type="button"
              onClick={closeViewer}
              className="rounded-full p-2 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
            >
              <IoClose className="size-6" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Status Content */}
      <div
        className="relative flex flex-1 items-center justify-center overflow-hidden"
        style={{
          backgroundColor: current.type === "text" ? current.backgroundColor || "#5008C8" : "#000",
        }}
      >
        {/* Left/Right tap navigation */}
        <button
          type="button"
          onClick={goPrev}
          className="absolute left-2 top-1/2 z-20 hidden md:flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/25 cursor-pointer"
        >
          <IoChevronBack className="size-6" />
        </button>
        <button
          type="button"
          onClick={goNext}
          className="absolute right-2 top-1/2 z-20 hidden md:flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/25 cursor-pointer"
        >
          <IoChevronForward className="size-6" />
        </button>

        {current.type === "text" && (
          <p className={`max-w-xl px-8 text-center text-3xl font-medium leading-snug ${fontClass}`}>
            {current.content}
          </p>
        )}
        {current.type === "image" && (
          <img
            src={current.mediaUrl}
            alt="Status"
            className="max-h-full max-w-full object-contain"
          />
        )}
        {current.type === "video" && (
          <video
            src={current.mediaUrl}
            autoPlay
            controls
            onEnded={goNext}
            className="max-h-full max-w-full"
          />
        )}

        {current.caption && (
          <div className="absolute bottom-24 left-0 right-0 bg-gradient-to-t from-black/80 px-6 py-4 text-center text-base">
            {current.caption}
          </div>
        )}
      </div>

      {/* Bottom Bar: Viewed By (owner) OR Reply Input (viewer) */}
      <div
        className="z-20 mx-auto w-full max-w-2xl px-4 pb-6 pt-2"
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
      >
        {viewingGroup.isMine ? (
          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={() => setShowViewers((v) => !v)}
              className="flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm hover:bg-white/25 cursor-pointer"
            >
              <IoEyeOutline className="size-4" />
              <span>
                {current.viewers?.length || 0} view{(current.viewers?.length || 0) === 1 ? "" : "s"}
              </span>
            </button>

            {showViewers && (
              <div className="mt-3 max-h-56 w-full max-w-sm overflow-y-auto rounded-xl bg-[#202c33] p-3 shadow-2xl wa-scrollbar">
                {(current.viewers || []).length === 0 ? (
                  <p className="py-3 text-center text-xs text-white/60">No views yet</p>
                ) : (
                  current.viewers.map((v, i) => (
                    <div key={i} className="flex items-center gap-3 py-2 border-b border-white/10 last:border-0">
                      <UserAvatar
                        src={v.userId?.avatar}
                        name={v.userId?.name || "Viewer"}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{v.userId?.name || "Viewer"}</p>
                        <p className="text-xs text-white/60">{formatStatusTime(v.viewedAt)}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleReply} className="flex items-center gap-2">
            <input
              value={replyText}
              onFocus={() => setPaused(true)}
              onBlur={() => setPaused(false)}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Reply to status..."
              className="flex-1 rounded-full bg-[#2a3942] px-4 py-2.5 text-sm text-white placeholder:text-white/50 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!replyText.trim() || sendingReply}
              className="flex size-10 items-center justify-center rounded-full orvix-gradient text-white disabled:opacity-40 cursor-pointer"
            >
              <IoSend className="size-4 translate-x-0.5" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
