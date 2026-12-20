import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/common/UserAvatar";
import { useUIStore } from "@/store/useUIStore";
import { useChatStore } from "@/store/useChatStore";
import { useAuthStore } from "@/store/useAuthStore";
import { getConversationDisplay } from "@/lib/formatters";
import { api } from "@/services/api";
import { toast } from "@/store/useToastStore";
import { IoCheckmark, IoSearch, IoSend } from "react-icons/io5";

export function ForwardModal() {
  const message = useUIStore((s) => s.forwardMessageTarget);
  const setMessage = useUIStore((s) => s.setForwardMessageTarget);
  const conversations = useChatStore((s) => s.conversations);
  const myId = useAuthStore((s) => s.user?._id);

  const [selectedIds, setSelectedIds] = useState([]);
  const [query, setQuery] = useState("");
  const [sending, setSending] = useState(false);

  const toggle = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const filtered = conversations.filter((c) => {
    const d = getConversationDisplay(c, myId);
    return d.name.toLowerCase().includes(query.trim().toLowerCase());
  });

  const handleForward = async () => {
    if (!message || selectedIds.length === 0) return;
    setSending(true);
    try {
      await api.post(`/messages/${message._id}/forward`, {
        conversationIds: selectedIds,
      });
      toast.success(
        `Forwarded to ${selectedIds.length} chat${selectedIds.length > 1 ? "s" : ""}`
      );
      setSelectedIds([]);
      setQuery("");
      setMessage(null);
    } catch (err) {
      toast.error(err.userMessage || "Failed to forward message");
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={Boolean(message)} onOpenChange={(open) => !open && setMessage(null)}>
      <DialogContent className="max-w-md p-0 overflow-hidden">
        <DialogHeader className="bg-wa-header px-5 py-4 border-b border-wa-border">
          <DialogTitle>Forward message to</DialogTitle>
        </DialogHeader>

        <div className="p-3 border-b border-wa-border">
          <div className="flex h-9 items-center gap-2 rounded-lg bg-wa-search px-3">
            <IoSearch className="size-4 text-wa-text-secondary" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search chats..."
              className="w-full bg-transparent text-sm text-wa-text focus:outline-none"
            />
          </div>
        </div>

        <div className="max-h-[320px] overflow-y-auto wa-scrollbar">
          {filtered.map((c) => {
            const d = getConversationDisplay(c, myId);
            const checked = selectedIds.includes(c._id);
            return (
              <button
                key={c._id}
                type="button"
                onClick={() => toggle(c._id)}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-wa-hover cursor-pointer"
              >
                <UserAvatar src={d.avatar} name={d.name} isGroup={c.isGroup} size="md" />
                <span className="flex-1 truncate text-[15px] text-wa-text">{d.name}</span>
                <div
                  className={`flex size-5 items-center justify-center rounded border transition ${
                    checked ? "border-wa-teal bg-wa-teal text-white" : "border-wa-text-secondary/50"
                  }`}
                >
                  {checked && <IoCheckmark className="size-3.5" />}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between border-t border-wa-border bg-wa-header px-4 py-3">
          <span className="text-xs text-wa-text-secondary">
            {selectedIds.length} selected
          </span>
          <button
            type="button"
            disabled={selectedIds.length === 0 || sending}
            onClick={handleForward}
            className="flex items-center gap-2 rounded-full bg-wa-teal px-5 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-40 cursor-pointer"
          >
            <IoSend className="size-3.5" />
            <span>{sending ? "Sending..." : "Forward"}</span>
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
