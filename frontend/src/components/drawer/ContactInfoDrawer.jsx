import React, { useEffect, useState } from "react";
import { UserAvatar } from "@/components/common/UserAvatar";
import { useUIStore } from "@/store/useUIStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useCallStore } from "@/store/useCallStore";
import { getOtherParticipant, formatLastSeen, formatFileSize } from "@/lib/formatters";
import { api } from "@/services/api";
import {
  IoClose,
  IoCallOutline,
  IoVideocamOutline,
  IoDocumentTextOutline,
  IoStarOutline,
} from "react-icons/io5";

export function ContactInfoDrawer({ conversation }) {
  const closeDrawer = useUIStore((s) => s.closeDrawer);
  const openDrawer = useUIStore((s) => s.openDrawer);
  const setLightboxMedia = useUIStore((s) => s.setLightboxMedia);
  const myId = useAuthStore((s) => s.user?._id);
  const startCall = useCallStore((s) => s.handlers.startCall);

  const other = getOtherParticipant(conversation, myId);
  const [sharedMedia, setSharedMedia] = useState([]);
  const [sharedDocs, setSharedDocs] = useState([]);

  useEffect(() => {
    api
      .get(`/messages/${conversation._id}/media`)
      .then(({ data }) => {
        setSharedMedia(data.media || []);
        setSharedDocs(data.docs || []);
      })
      .catch(() => {});
  }, [conversation._id]);

  if (!other) return null;

  return (
    <div className="flex h-full flex-col bg-wa-panel">
      <header className="flex h-[60px] shrink-0 items-center gap-4 border-b border-wa-border bg-wa-header px-4">
        <button
          type="button"
          onClick={closeDrawer}
          className="rounded-full p-1.5 text-wa-icon hover:bg-wa-hover cursor-pointer"
        >
          <IoClose className="size-5" />
        </button>
        <h3 className="text-[16px] font-medium text-wa-text">Contact info</h3>
      </header>

      <div className="flex-1 overflow-y-auto wa-scrollbar">
        <div className="flex flex-col items-center bg-wa-panel px-6 py-7 border-b-8 border-wa-search/60">
          <UserAvatar src={other.avatar} name={other.name} size="2xl" />
          <h4 className="mt-4 text-xl font-medium text-wa-text">{other.name}</h4>
          <p className="text-sm text-wa-text-secondary">{other.email}</p>
          <p className="mt-1 text-xs text-wa-teal">
            {other.isOnline ? "online" : other.lastSeen ? formatLastSeen(other.lastSeen) : ""}
          </p>

          <div className="mt-5 flex items-center gap-6">
            <button
              type="button"
              onClick={() =>
                startCall?.({
                  targetUsers: [other],
                  conversationId: conversation._id,
                  callType: "voice",
                })
              }
              className="flex flex-col items-center gap-1.5 text-wa-teal cursor-pointer"
            >
              <span className="flex size-11 items-center justify-center rounded-full bg-wa-teal/15">
                <IoCallOutline className="size-5" />
              </span>
              <span className="text-xs">Voice</span>
            </button>
            <button
              type="button"
              onClick={() =>
                startCall?.({
                  targetUsers: [other],
                  conversationId: conversation._id,
                  callType: "video",
                })
              }
              className="flex flex-col items-center gap-1.5 text-wa-teal cursor-pointer"
            >
              <span className="flex size-11 items-center justify-center rounded-full bg-wa-teal/15">
                <IoVideocamOutline className="size-5" />
              </span>
              <span className="text-xs">Video</span>
            </button>
          </div>
        </div>

        <div className="border-b-8 border-wa-search/60 px-5 py-4">
          <p className="text-xs text-wa-text-secondary">About</p>
          <p className="mt-1 text-sm text-wa-text">{other.about || "Hey there! I am using Orvix."}</p>
        </div>

        <button
          type="button"
          onClick={() => openDrawer("starred")}
          className="flex w-full items-center gap-3 border-b-8 border-wa-search/60 px-5 py-4 text-left hover:bg-wa-hover cursor-pointer"
        >
          <IoStarOutline className="size-5 text-wa-icon" />
          <span className="text-sm text-wa-text">Starred messages</span>
        </button>

        <div className="px-5 py-4">
          <p className="mb-3 text-xs font-medium text-wa-text-secondary">
            Media &amp; docs ({sharedMedia.length + sharedDocs.length})
          </p>
          {sharedMedia.length > 0 && (
            <div className="grid grid-cols-3 gap-1.5 mb-4">
              {sharedMedia.slice(0, 9).map((m) => (
                <button
                  key={m._id}
                  type="button"
                  onClick={() =>
                    setLightboxMedia({ url: m.mediaUrl, type: m.type, caption: m.text })
                  }
                  className="aspect-square overflow-hidden rounded bg-wa-search cursor-pointer"
                >
                  {m.type === "video" ? (
                    <video src={m.mediaUrl} className="h-full w-full object-cover" />
                  ) : (
                    <img src={m.mediaUrl} alt="" className="h-full w-full object-cover" />
                  )}
                </button>
              ))}
            </div>
          )}

          {sharedDocs.length > 0 && (
            <div className="space-y-2">
              {sharedDocs.slice(0, 5).map((d) => (
                <a
                  key={d._id}
                  href={d.mediaUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2.5 rounded-lg bg-wa-search p-2.5 hover:opacity-90"
                >
                  <IoDocumentTextOutline className="size-5 shrink-0 text-wa-teal" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-wa-text">{d.fileName}</p>
                    <p className="text-[11px] text-wa-text-secondary">{formatFileSize(d.fileSize)}</p>
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
