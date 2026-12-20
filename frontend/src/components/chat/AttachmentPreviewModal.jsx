import React, { useState, useEffect } from "react";
import { IoClose, IoSend, IoDocumentTextOutline } from "react-icons/io5";
import { RiNumber1 } from "react-icons/ri";
import { formatFileSize } from "@/lib/formatters";
import { cn } from "@/lib/utils";

export function AttachmentPreviewModal({ file, onClose, onSend, sending }) {
  const [caption, setCaption] = useState("");
  const [isViewOnce, setIsViewOnce] = useState(false);
  const [previewUrl, setPreviewUrl] = useState("");

  const isImage = file?.type?.startsWith("image/");
  const isVideo = file?.type?.startsWith("video/");
  const supportsViewOnce = isImage || isVideo;

  useEffect(() => {
    if (!file) return;
    if (isImage || isVideo) {
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreviewUrl("");
  }, [file, isImage, isVideo]);

  if (!file) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onSend({ file, caption: caption.trim(), isViewOnce: supportsViewOnce && isViewOnce });
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0b141a]/95 text-white">
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <button
          type="button"
          onClick={onClose}
          disabled={sending}
          className="rounded-full p-2 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <IoClose className="size-6" />
        </button>
        <span className="truncate text-sm text-white/80">{file.name}</span>
        <span className="text-xs text-white/50">{formatFileSize(file.size)}</span>
      </div>

      <div className="flex flex-1 items-center justify-center overflow-hidden p-4">
        {isImage && previewUrl && (
          <img
            src={previewUrl}
            alt="Preview"
            className="max-h-full max-w-full rounded-lg object-contain"
          />
        )}
        {isVideo && previewUrl && (
          <video
            src={previewUrl}
            controls
            className="max-h-full max-w-full rounded-lg"
          />
        )}
        {!isImage && !isVideo && (
          <div className="flex flex-col items-center gap-3 rounded-2xl bg-white/10 px-10 py-12 text-center">
            <IoDocumentTextOutline className="size-16 text-[#0088F8]" />
            <p className="max-w-xs truncate text-base font-medium">{file.name}</p>
            <p className="text-xs text-white/60">
              {formatFileSize(file.size)} • {file.type || "Document"}
            </p>
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="mx-auto flex w-full max-w-2xl items-center gap-3 px-4 pb-6 pt-2"
      >
        <div className="flex flex-1 items-center gap-2 rounded-full bg-[#2a3942] px-4 py-2">
          <input
            type="text"
            autoFocus
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Add a caption..."
            className="w-full bg-transparent text-sm text-white placeholder:text-white/50 focus:outline-none"
          />
          {supportsViewOnce && (
            <button
              type="button"
              onClick={() => setIsViewOnce((v) => !v)}
              title={isViewOnce ? "View once enabled" : "Set photo/video to view once"}
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-full border-2 transition cursor-pointer",
                isViewOnce
                  ? "border-[#7818F8] bg-[#7818F8] text-white"
                  : "border-dashed border-white/60 text-white/80 hover:border-white"
              )}
            >
              <RiNumber1 className="size-3.5" />
            </button>
          )}
        </div>

        <button
          type="submit"
          disabled={sending}
          className="flex size-12 shrink-0 items-center justify-center rounded-full orvix-gradient text-white shadow-lg transition hover:brightness-110 disabled:opacity-60 cursor-pointer"
        >
          {sending ? (
            <div className="size-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
          ) : (
            <IoSend className="size-5 translate-x-0.5" />
          )}
        </button>
      </form>
      {isViewOnce && (
        <p className="pb-4 text-center text-xs text-[#c4b5fd]">
          Photo/video set to view once. Recipient can only open it one time.
        </p>
      )}
    </div>
  );
}
