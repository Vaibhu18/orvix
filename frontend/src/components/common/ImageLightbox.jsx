import React from "react";
import { useUIStore } from "@/store/useUIStore";
import { IoClose, IoDownloadOutline } from "react-icons/io5";

export function ImageLightbox() {
  const lightbox = useUIStore((s) => s.lightboxMedia);
  const setLightbox = useUIStore((s) => s.setLightboxMedia);

  if (!lightbox) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col bg-black/95 text-white"
      onClick={() => setLightbox(null)}
    >
      <div
        className="flex h-14 items-center justify-between px-4"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="truncate text-sm text-white/80">{lightbox.caption || lightbox.fileName || ""}</span>
        <div className="flex items-center gap-2">
          {lightbox.url && (
            <a
              href={lightbox.url}
              download={lightbox.fileName || "media"}
              target="_blank"
              rel="noreferrer"
              className="rounded-full p-2 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
              title="Download"
            >
              <IoDownloadOutline className="size-5" />
            </a>
          )}
          <button
            type="button"
            onClick={() => setLightbox(null)}
            className="rounded-full p-2 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            <IoClose className="size-6" />
          </button>
        </div>
      </div>

      <div
        className="flex flex-1 items-center justify-center p-4 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {lightbox.type === "video" ? (
          <video
            src={lightbox.url}
            controls
            autoPlay
            className="max-h-full max-w-full rounded-md outline-none"
          />
        ) : (
          <img
            src={lightbox.url}
            alt={lightbox.caption || "Media"}
            className="max-h-full max-w-full object-contain rounded-md select-none"
          />
        )}
      </div>

      {lightbox.caption && (
        <div className="pb-6 pt-2 text-center text-sm text-white/90">{lightbox.caption}</div>
      )}
    </div>
  );
}
