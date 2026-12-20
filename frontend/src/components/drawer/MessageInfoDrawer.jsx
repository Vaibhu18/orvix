import React from "react";
import { UserAvatar } from "@/components/common/UserAvatar";
import { useUIStore } from "@/store/useUIStore";
import { formatStatusTime } from "@/lib/formatters";
import { IoClose, IoCheckmarkDone } from "react-icons/io5";

export function MessageInfoDrawer({ message }) {
  const closeDrawer = useUIStore((s) => s.closeDrawer);
  if (!message) return null;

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
        <h3 className="text-[16px] font-medium text-wa-text">Message info</h3>
      </header>

      <div className="flex-1 overflow-y-auto wa-scrollbar">
        <div className="wa-chat-wallpaper p-5 border-b border-wa-border">
          <div className="relative z-10 ml-auto max-w-[90%] rounded-lg bg-wa-bubble-out px-3 py-2 text-sm text-wa-text shadow">
            {message.text || message.fileName || `[${message.type}]`}
          </div>
        </div>

        <div className="border-b-8 border-wa-search/60 px-5 py-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-[#53bdeb]">
            <IoCheckmarkDone className="size-5" />
            <span>Read</span>
          </div>
          {(message.readBy || []).length === 0 ? (
            <p className="text-xs text-wa-text-secondary">Not read yet</p>
          ) : (
            <div className="space-y-3">
              {message.readBy.map((r, i) => (
                <div key={i} className="flex items-center gap-3">
                  <UserAvatar src={r.userId?.avatar} name={r.userId?.name || "User"} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-wa-text">{r.userId?.name || "User"}</p>
                    <p className="text-xs text-wa-text-secondary">{formatStatusTime(r.at)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="px-5 py-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-wa-text-secondary">
            <IoCheckmarkDone className="size-5" />
            <span>Delivered</span>
          </div>
          {(message.deliveredTo || []).length === 0 ? (
            <p className="text-xs text-wa-text-secondary">Sent</p>
          ) : (
            <div className="space-y-3">
              {message.deliveredTo.map((d, i) => (
                <div key={i} className="flex items-center gap-3">
                  <UserAvatar src={d.userId?.avatar} name={d.userId?.name || "User"} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-wa-text">{d.userId?.name || "User"}</p>
                    <p className="text-xs text-wa-text-secondary">{formatStatusTime(d.at)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
