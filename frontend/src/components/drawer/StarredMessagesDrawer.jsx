import React, { useEffect, useState } from "react";
import { UserAvatar } from "@/components/common/UserAvatar";
import { useUIStore } from "@/store/useUIStore";
import { useChatStore } from "@/store/useChatStore";
import { api } from "@/services/api";
import { formatChatListTime } from "@/lib/formatters";
import { IoClose, IoStar } from "react-icons/io5";

export function StarredMessagesDrawer({ conversation = null, onBack = null }) {
  const closeDrawer = useUIStore((s) => s.closeDrawer);
  const setHighlightMessageId = useUIStore((s) => s.setHighlightMessageId);
  const selectConversation = useChatStore((s) => s.selectConversation);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .get("/messages/starred/all", {
        params: conversation ? { conversationId: conversation._id } : {},
      })
      .then(({ data }) => setMessages(data.messages || []))
      .finally(() => setLoading(false));
  }, [conversation?._id]);

  const handleJump = async (m) => {
    const cid = (m.conversationId?._id || m.conversationId)?.toString();
    await selectConversation(cid);
    setTimeout(() => setHighlightMessageId(m._id), 250);
  };

  return (
    <div className="flex h-full flex-col bg-wa-panel">
      <header className="flex h-[60px] shrink-0 items-center gap-4 border-b border-wa-border bg-wa-header px-4">
        <button
          type="button"
          onClick={onBack || closeDrawer}
          className="rounded-full p-1.5 text-wa-icon hover:bg-wa-hover cursor-pointer"
        >
          <IoClose className="size-5" />
        </button>
        <h3 className="text-[16px] font-medium text-wa-text">Starred messages</h3>
      </header>

      <div className="flex-1 overflow-y-auto wa-scrollbar">
        {loading ? (
          <p className="p-6 text-center text-sm text-wa-text-secondary">Loading...</p>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <IoStar className="mb-3 size-12 text-wa-text-secondary/30" />
            <p className="text-sm text-wa-text-secondary">No starred messages yet</p>
          </div>
        ) : (
          messages.map((m) => (
            <button
              key={m._id}
              type="button"
              onClick={() => handleJump(m)}
              className="flex w-full items-start gap-3 border-b border-wa-border px-4 py-3 text-left hover:bg-wa-hover cursor-pointer"
            >
              <UserAvatar src={m.senderId?.avatar} name={m.senderId?.name} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between text-xs text-wa-text-secondary">
                  <span className="truncate font-medium text-wa-text">{m.senderId?.name}</span>
                  <span>{formatChatListTime(m.createdAt)}</span>
                </div>
                <p className="mt-1 rounded-md bg-wa-search px-2.5 py-1.5 text-sm text-wa-text line-clamp-3">
                  {m.text || m.fileName || `[${m.type}]`}
                </p>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
