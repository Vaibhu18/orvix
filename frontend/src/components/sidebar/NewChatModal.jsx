import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/common/UserAvatar";
import { api } from "@/services/api";
import { useChatStore } from "@/store/useChatStore";
import { useUIStore } from "@/store/useUIStore";
import { toast } from "@/store/useToastStore";
import { IoSearch } from "react-icons/io5";
import { MdGroupAdd } from "react-icons/md";

export function NewChatModal() {
  const open = useUIStore((s) => s.newChatOpen);
  const setOpen = useUIStore((s) => s.setNewChatOpen);
  const setNewGroupOpen = useUIStore((s) => s.setNewGroupOpen);
  const setActiveTab = useUIStore((s) => s.setActiveTab);
  const startDirectChat = useChatStore((s) => s.startDirectChat);

  const [query, setQuery] = useState("");
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const { data } = await api.get("/users/search", { params: { q: query } });
        setUsers(data.users || []);
      } catch {
        toast.error("Failed to search users");
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [open, query]);

  const handleSelectUser = async (user) => {
    try {
      await startDirectChat(user._id);
      setOpen(false);
      setActiveTab("chats");
    } catch (err) {
      toast.error(err.userMessage || "Could not start chat");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md p-0 overflow-hidden">
        <DialogHeader className="bg-wa-header px-5 py-4 border-b border-wa-border">
          <DialogTitle>New chat</DialogTitle>
        </DialogHeader>

        <div className="p-3 border-b border-wa-border">
          <div className="flex h-9 items-center gap-2.5 rounded-lg bg-wa-search px-3">
            <IoSearch className="size-4 text-wa-text-secondary" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or email..."
              className="w-full bg-transparent text-sm text-wa-text placeholder:text-wa-text-secondary focus:outline-none"
            />
          </div>
        </div>

        <div className="max-h-[380px] overflow-y-auto wa-scrollbar">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setNewGroupOpen(true);
            }}
            className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-wa-hover border-b border-wa-border cursor-pointer"
          >
            <div className="flex size-11 items-center justify-center rounded-full bg-wa-teal text-white">
              <MdGroupAdd className="size-5" />
            </div>
            <span className="text-[15px] font-medium text-wa-text">New group</span>
          </button>

          {loading ? (
            <div className="p-6 text-center text-sm text-wa-text-secondary">Searching users...</div>
          ) : users.length === 0 ? (
            <div className="p-6 text-center text-sm text-wa-text-secondary">
              No registered users found.
            </div>
          ) : (
            users.map((u) => (
              <button
                key={u._id}
                type="button"
                onClick={() => handleSelectUser(u)}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-wa-hover cursor-pointer"
              >
                <UserAvatar src={u.avatar} name={u.name} isOnline={u.isOnline} showOnlineDot size="md" />
                <div className="min-w-0 flex-1 border-b border-wa-border pb-2">
                  <p className="truncate text-[15px] font-medium text-wa-text">{u.name}</p>
                  <p className="truncate text-[12.5px] text-wa-text-secondary">
                    {u.about || u.email}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
