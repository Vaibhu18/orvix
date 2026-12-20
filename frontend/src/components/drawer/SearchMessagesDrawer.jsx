import React, { useState, useEffect } from "react";
import { useUIStore } from "@/store/useUIStore";
import { api } from "@/services/api";
import { formatChatListTime } from "@/lib/formatters";
import { IoClose, IoSearch } from "react-icons/io5";

export function SearchMessagesDrawer({ conversation }) {
  const closeDrawer = useUIStore((s) => s.closeDrawer);
  const setHighlightMessageId = useUIStore((s) => s.setHighlightMessageId);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const { data } = await api.get(`/messages/${conversation._id}/search`, {
          params: { q: query.trim() },
        });
        setResults(data.messages || []);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [query, conversation._id]);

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
        <h3 className="text-[16px] font-medium text-wa-text">Search messages</h3>
      </header>

      <div className="p-3 border-b border-wa-border">
        <div className="flex h-9 items-center gap-2 rounded-lg bg-wa-search px-3">
          <IoSearch className="size-4 text-wa-text-secondary" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search..."
            className="w-full bg-transparent text-sm text-wa-text focus:outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto wa-scrollbar">
        {loading ? (
          <p className="p-6 text-center text-sm text-wa-text-secondary">Searching...</p>
        ) : !query.trim() ? (
          <p className="p-8 text-center text-sm text-wa-text-secondary">
            Search for messages inside this chat.
          </p>
        ) : results.length === 0 ? (
          <p className="p-8 text-center text-sm text-wa-text-secondary">No messages found.</p>
        ) : (
          results.map((m) => (
            <button
              key={m._id}
              type="button"
              onClick={() => setHighlightMessageId(m._id)}
              className="flex w-full flex-col gap-1 border-b border-wa-border px-4 py-3 text-left hover:bg-wa-hover cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs text-wa-text-secondary">
                <span className="font-medium text-wa-teal">{m.senderId?.name}</span>
                <span>{formatChatListTime(m.createdAt)}</span>
              </div>
              <p className="line-clamp-2 text-sm text-wa-text">{m.text || m.fileName}</p>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
