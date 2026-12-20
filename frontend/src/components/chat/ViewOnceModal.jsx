import React, { useEffect, useState } from "react";
import { useUIStore } from "@/store/useUIStore";
import { useChatStore } from "@/store/useChatStore";
import { api } from "@/services/api";
import { toast } from "@/store/useToastStore";
import { IoClose } from "react-icons/io5";
import { RiNumber1 } from "react-icons/ri";

export function ViewOnceModal() {
  const target = useUIStore((s) => s.viewOnceTarget);
  const setTarget = useUIStore((s) => s.setViewOnceTarget);
  const [loading, setLoading] = useState(false);
  const [mediaData, setMediaData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!target) {
      setMediaData(null);
      setError("");
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError("");

    api
      .post(`/messages/${target._id}/view-once`)
      .then(({ data }) => {
        if (cancelled) return;
        setMediaData(data);
        // Mark opened in store immediately
        useChatStore.getState().markViewOnceOpened({
          messageId: target._id,
          conversationId: (target.conversationId?._id || target.conversationId).toString(),
          userId: "me",
          viewedAt: data.viewedAt,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err.userMessage || "This media has already been opened.";
        setError(msg);
        toast.error(msg);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [target]);

  if (!target) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col bg-black text-white select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="flex h-14 items-center justify-between px-4 border-b border-white/10">
        <div className="flex items-center gap-2">
          <span className="flex size-6 items-center justify-center rounded-full border border-[#0088F8] text-[#0088F8]">
            <RiNumber1 className="size-3.5" />
          </span>
          <span className="text-sm font-medium">
            {target.senderId?.name || "View once"} • Cannot be reopened after closing
          </span>
        </div>
        <button
          type="button"
          onClick={() => setTarget(null)}
          className="rounded-full p-2 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <IoClose className="size-6" />
        </button>
      </div>

      <div className="flex flex-1 items-center justify-center p-4 overflow-hidden">
        {loading ? (
          <div className="flex flex-col items-center gap-3">
            <div className="size-8 animate-spin rounded-full border-2 border-[#7818F8] border-t-transparent" />
            <span className="text-sm text-white/70">Opening view-once media...</span>
          </div>
        ) : error ? (
          <p className="text-sm text-white/70">{error}</p>
        ) : mediaData?.type === "video" ? (
          <video
            src={mediaData.mediaUrl}
            controls
            autoPlay
            controlsList="nodownload noremoteplayback"
            disablePictureInPicture
            onContextMenu={(e) => e.preventDefault()}
            className="max-h-full max-w-full rounded-lg outline-none"
          />
        ) : mediaData?.mediaUrl ? (
          <img
            src={mediaData.mediaUrl}
            alt="View once"
            draggable={false}
            onContextMenu={(e) => e.preventDefault()}
            className="max-h-full max-w-full object-contain rounded-lg pointer-events-none"
          />
        ) : null}
      </div>

      {mediaData?.text && (
        <div className="pb-6 pt-2 text-center text-sm text-white/90">{mediaData.text}</div>
      )}
    </div>
  );
}
