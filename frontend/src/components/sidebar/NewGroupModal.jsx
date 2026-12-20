import React, { useState, useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/common/UserAvatar";
import { Input } from "@/components/ui/input";
import { api } from "@/services/api";
import { useChatStore } from "@/store/useChatStore";
import { useUIStore } from "@/store/useUIStore";
import { getSocket } from "@/services/socket";
import { toast } from "@/store/useToastStore";
import { IoSearch, IoClose, IoCameraOutline, IoCheckmark } from "react-icons/io5";

export function NewGroupModal() {
  const open = useUIStore((s) => s.newGroupOpen);
  const setOpen = useUIStore((s) => s.setNewGroupOpen);
  const setActiveTab = useUIStore((s) => s.setActiveTab);
  const upsertConversation = useChatStore((s) => s.upsertConversation);
  const selectConversation = useChatStore((s) => s.selectConversation);

  const [step, setStep] = useState(1);
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [groupName, setGroupName] = useState("");
  const [groupDescription, setGroupDescription] = useState("");
  const [iconFile, setIconFile] = useState(null);
  const [iconPreview, setIconPreview] = useState("");
  const [creating, setCreating] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    if (!open) {
      setStep(1);
      setQuery("");
      setSelectedIds([]);
      setGroupName("");
      setGroupDescription("");
      setIconFile(null);
      setIconPreview("");
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get("/users/search", { params: { q: query } });
        setUsers(data.users || []);
      } catch {
        // ignore
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [open, query]);

  const toggleUser = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleIconPick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIconFile(file);
    setIconPreview(URL.createObjectURL(file));
  };

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (!groupName.trim()) return toast.error("Please enter a group name.");
    setCreating(true);
    try {
      const formData = new FormData();
      formData.append("groupName", groupName.trim());
      formData.append("groupDescription", groupDescription.trim());
      formData.append("participantIds", JSON.stringify(selectedIds));
      if (iconFile) formData.append("groupIcon", iconFile);

      const { data } = await api.post("/conversations/group", formData);
      upsertConversation(data.conversation);
      getSocket()?.emit("conversation:join", data.conversation._id);
      await selectConversation(data.conversation._id);
      setActiveTab("chats");
      setOpen(false);
      toast.success(`Group "${data.conversation.groupName}" created!`);
    } catch (err) {
      toast.error(err.userMessage || "Failed to create group");
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md p-0 overflow-hidden">
        <DialogHeader className="bg-wa-header px-5 py-4 border-b border-wa-border">
          <DialogTitle>
            {step === 1 ? "Add group members" : "New group details"}
          </DialogTitle>
        </DialogHeader>

        {step === 1 ? (
          <div className="flex flex-col">
            <div className="p-3 border-b border-wa-border">
              <div className="flex h-9 items-center gap-2 rounded-lg bg-wa-search px-3">
                <IoSearch className="size-4 text-wa-text-secondary" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search contacts..."
                  className="w-full bg-transparent text-sm text-wa-text placeholder:text-wa-text-secondary focus:outline-none"
                />
              </div>
              {selectedIds.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selectedIds.map((id) => {
                    const u = users.find((x) => x._id === id);
                    return (
                      <span
                        key={id}
                        className="inline-flex items-center gap-1 rounded-full bg-wa-teal/15 px-2.5 py-0.5 text-xs font-medium text-wa-teal"
                      >
                        {u?.name || "Member"}
                        <button type="button" onClick={() => toggleUser(id)}>
                          <IoClose className="size-3.5" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="max-h-[300px] overflow-y-auto wa-scrollbar">
              {users.map((u) => {
                const checked = selectedIds.includes(u._id);
                return (
                  <button
                    key={u._id}
                    type="button"
                    onClick={() => toggleUser(u._id)}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-wa-hover cursor-pointer"
                  >
                    <UserAvatar src={u.avatar} name={u.name} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] text-wa-text">{u.name}</p>
                      <p className="truncate text-[12px] text-wa-text-secondary">{u.email}</p>
                    </div>
                    <div
                      className={`flex size-5 items-center justify-center rounded-full border transition ${
                        checked ? "border-wa-teal bg-wa-teal text-white" : "border-wa-text-secondary/50"
                      }`}
                    >
                      {checked && <IoCheckmark className="size-3.5" />}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end border-t border-wa-border p-3">
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => setStep(2)}
                className="rounded-full bg-wa-teal px-6 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-40 cursor-pointer"
              >
                Next ({selectedIds.length})
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreateGroup} className="space-y-4 p-5">
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="group relative flex size-24 items-center justify-center overflow-hidden rounded-full bg-wa-search text-wa-icon transition hover:opacity-90 cursor-pointer"
              >
                {iconPreview ? (
                  <img src={iconPreview} alt="Group icon" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex flex-col items-center gap-1">
                    <IoCameraOutline className="size-7" />
                    <span className="text-[10px] uppercase tracking-wide">Add Icon</span>
                  </div>
                )}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleIconPick}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-wa-teal">Group subject</label>
              <Input
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Enter group name"
                maxLength={100}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-wa-text-secondary">
                Description (optional)
              </label>
              <textarea
                value={groupDescription}
                onChange={(e) => setGroupDescription(e.target.value)}
                placeholder="Add a group description..."
                rows={3}
                maxLength={512}
                className="w-full rounded-lg bg-wa-search p-3 text-sm text-wa-text placeholder:text-wa-text-secondary focus:outline-none focus:ring-1 focus:ring-wa-teal"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded-full px-4 py-2 text-sm text-wa-text-secondary hover:bg-wa-hover cursor-pointer"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={creating || !groupName.trim()}
                className="rounded-full bg-wa-teal px-6 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {creating ? "Creating..." : "Create group"}
              </button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
