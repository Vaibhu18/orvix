import React, { useState, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useUIStore } from "@/store/useUIStore";
import { useStatusStore } from "@/store/useStatusStore";
import { api } from "@/services/api";
import { toast } from "@/store/useToastStore";
import { IoSend, IoColorPaletteOutline, IoImageOutline, IoTextOutline } from "react-icons/io5";

const BG_COLORS = [
  "#5008C8",
  "#0088F8",
  "#7818F8",
  "#A000F0",
  "#b45309",
  "#0f766e",
  "#334155",
  "#065f46",
];

const FONTS = [
  { id: "sans", label: "Sans", className: "font-sans" },
  { id: "serif", label: "Serif", className: "font-serif" },
  { id: "mono", label: "Mono", className: "font-mono" },
];

export function CreateStatusModal() {
  const open = useUIStore((s) => s.createStatusOpen);
  const setOpen = useUIStore((s) => s.setCreateStatusOpen);
  const addMyStatus = useStatusStore((s) => s.addMyStatus);

  const [mode, setMode] = useState("text"); // "text" | "media"
  const [content, setContent] = useState("");
  const [bgIdx, setBgIdx] = useState(0);
  const [fontIdx, setFontIdx] = useState(0);
  const [mediaFile, setMediaFile] = useState(null);
  const [mediaPreview, setMediaPreview] = useState("");
  const [caption, setCaption] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef(null);

  const reset = () => {
    setContent("");
    setCaption("");
    setMediaFile(null);
    setMediaPreview("");
    setMode("text");
  };

  const handleFilePick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaFile(file);
    setMediaPreview(URL.createObjectURL(file));
    setMode("media");
  };

  const handlePublish = async (e) => {
    e.preventDefault();
    if (mode === "text" && !content.trim()) return toast.error("Type something for your status.");
    if (mode === "media" && !mediaFile) return toast.error("Select an image or video.");

    setSubmitting(true);
    try {
      let data;
      if (mode === "media") {
        const fd = new FormData();
        fd.append("type", mediaFile.type.startsWith("video/") ? "video" : "image");
        fd.append("media", mediaFile);
        if (caption.trim()) fd.append("caption", caption.trim());
        const res = await api.post("/statuses", fd);
        data = res.data;
      } else {
        const res = await api.post("/statuses", {
          type: "text",
          content: content.trim(),
          backgroundColor: BG_COLORS[bgIdx],
          font: FONTS[fontIdx].id,
        });
        data = res.data;
      }

      addMyStatus(data.status);
      toast.success("Status shared! Auto-expires in 24 hours.");
      reset();
      setOpen(false);
    } catch (err) {
      toast.error(err.userMessage || "Failed to post status");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(val) => {
        if (!val) reset();
        setOpen(val);
      }}
    >
      <DialogContent className="max-w-md p-0 overflow-hidden">
        <DialogHeader className="bg-wa-header px-5 py-3.5 border-b border-wa-border">
          <DialogTitle className="flex items-center justify-between pr-6">
            <span>New status</span>
            <div className="flex items-center gap-1 rounded-full bg-wa-search p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMode("text")}
                className={`flex items-center gap-1 rounded-full px-3 py-1 transition cursor-pointer ${
                  mode === "text" ? "bg-wa-teal text-white" : "text-wa-text-secondary"
                }`}
              >
                <IoTextOutline className="size-3.5" /> Text
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className={`flex items-center gap-1 rounded-full px-3 py-1 transition cursor-pointer ${
                  mode === "media" ? "bg-wa-teal text-white" : "text-wa-text-secondary"
                }`}
              >
                <IoImageOutline className="size-3.5" /> Media
              </button>
            </div>
          </DialogTitle>
        </DialogHeader>

        <input
          ref={fileRef}
          type="file"
          accept="image/*,video/*"
          className="hidden"
          onChange={handleFilePick}
        />

        <form onSubmit={handlePublish} className="flex flex-col">
          {mode === "text" ? (
            <div
              className="relative flex h-[320px] flex-col items-center justify-center p-6 transition-colors"
              style={{ backgroundColor: BG_COLORS[bgIdx] }}
            >
              <textarea
                autoFocus
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Type a status"
                maxLength={700}
                rows={4}
                className={`w-full resize-none bg-transparent text-center text-2xl font-medium text-white placeholder:text-white/60 focus:outline-none ${FONTS[fontIdx].className}`}
              />
              <div className="absolute bottom-3 left-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBgIdx((i) => (i + 1) % BG_COLORS.length)}
                  className="flex size-9 items-center justify-center rounded-full bg-black/25 text-white hover:bg-black/40 cursor-pointer"
                  title="Change background color"
                >
                  <IoColorPaletteOutline className="size-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setFontIdx((i) => (i + 1) % FONTS.length)}
                  className="flex h-9 items-center justify-center rounded-full bg-black/25 px-3 text-xs font-semibold text-white hover:bg-black/40 cursor-pointer"
                >
                  {FONTS[fontIdx].label}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex h-[320px] flex-col items-center justify-center bg-black p-2">
              {mediaFile?.type?.startsWith("video/") ? (
                <video src={mediaPreview} controls className="max-h-full max-w-full rounded" />
              ) : mediaPreview ? (
                <img
                  src={mediaPreview}
                  alt="Status preview"
                  className="max-h-full max-w-full object-contain rounded"
                />
              ) : null}
            </div>
          )}

          <div className="flex items-center gap-2 border-t border-wa-border bg-wa-header p-3">
            {mode === "media" ? (
              <input
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Add a caption..."
                className="flex-1 rounded-full bg-wa-input-bg px-4 py-2 text-sm text-wa-text focus:outline-none"
              />
            ) : (
              <span className="flex-1 pl-2 text-xs text-wa-text-secondary">
                Auto-deletes after 24 hours
              </span>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-wa-teal text-white shadow hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <div className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : (
                <IoSend className="size-4 translate-x-0.5" />
              )}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
