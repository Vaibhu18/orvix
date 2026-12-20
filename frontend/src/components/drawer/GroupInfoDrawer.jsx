import React, { useState, useRef } from "react";
import { UserAvatar } from "@/components/common/UserAvatar";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useUIStore } from "@/store/useUIStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";
import { api } from "@/services/api";
import { toast } from "@/store/useToastStore";
import {
  IoClose,
  IoCameraOutline,
  IoPencilOutline,
  IoCheckmark,
  IoPersonAddOutline,
  IoLogOutOutline,
  IoTrashOutline,
  IoShieldCheckmarkOutline,
} from "react-icons/io5";

export function GroupInfoDrawer({ conversation }) {
  const closeDrawer = useUIStore((s) => s.closeDrawer);
  const myId = useAuthStore((s) => s.user?._id?.toString());
  const upsertConversation = useChatStore((s) => s.upsertConversation);
  const removeConversation = useChatStore((s) => s.removeConversation);

  const [editing, setEditing] = useState(false);
  const [groupName, setGroupName] = useState(conversation.groupName || "");
  const [groupDesc, setGroupDesc] = useState(conversation.groupDescription || "");
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const iconInputRef = useRef(null);

  const adminIds = new Set((conversation.admins || []).map((a) => (a?._id || a)?.toString()));
  const isAdmin = adminIds.has(myId);

  const handleSaveInfo = async () => {
    try {
      const { data } = await api.patch(`/conversations/${conversation._id}/group`, {
        groupName,
        groupDescription: groupDesc,
      });
      upsertConversation(data.conversation);
      setEditing(false);
      toast.success("Group info updated");
    } catch (err) {
      toast.error(err.userMessage || "Failed to update group");
    }
  };

  const handleIconChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("groupIcon", file);
    try {
      const { data } = await api.patch(`/conversations/${conversation._id}/group`, fd);
      upsertConversation(data.conversation);
      toast.success("Group icon updated");
    } catch (err) {
      toast.error(err.userMessage || "Failed to update group icon");
    }
  };

  const openAddMembers = async () => {
    setAddModalOpen(true);
    try {
      const { data } = await api.get("/users/search", { params: { q: "" } });
      const existing = new Set((conversation.participants || []).map((p) => (p._id || p).toString()));
      setSearchResults((data.users || []).filter((u) => !existing.has(u._id)));
    } catch {
      // ignore
    }
  };

  const handleAddMember = async (memberId) => {
    try {
      const { data } = await api.post(`/conversations/${conversation._id}/members`, {
        memberIds: [memberId],
      });
      upsertConversation(data.conversation);
      setSearchResults((prev) => prev.filter((u) => u._id !== memberId));
      toast.success("Member added");
    } catch (err) {
      toast.error(err.userMessage || "Failed to add member");
    }
  };

  const handleRemoveMember = async (memberId) => {
    try {
      const { data } = await api.delete(`/conversations/${conversation._id}/members/${memberId}`);
      upsertConversation(data.conversation);
      toast.success("Member removed");
    } catch (err) {
      toast.error(err.userMessage || "Failed to remove member");
    }
  };

  const handleToggleAdmin = async (memberId, action) => {
    try {
      const { data } = await api.patch(`/conversations/${conversation._id}/admins`, {
        memberId,
        action,
      });
      upsertConversation(data.conversation);
      toast.success(action === "promote" ? "Promoted to admin" : "Admin removed");
    } catch (err) {
      toast.error(err.userMessage || "Action failed");
    }
  };

  const handleExit = async () => {
    try {
      await api.post(`/conversations/${conversation._id}/exit`);
      removeConversation(conversation._id);
      closeDrawer();
      toast.success("Exited group");
    } catch (err) {
      toast.error(err.userMessage || "Failed to exit group");
    }
  };

  const handleDeleteGroup = async () => {
    try {
      await api.delete(`/conversations/${conversation._id}`);
      removeConversation(conversation._id);
      closeDrawer();
      toast.success("Group deleted");
    } catch (err) {
      toast.error(err.userMessage || "Failed to delete group");
    }
  };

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
        <h3 className="text-[16px] font-medium text-wa-text">Group info</h3>
      </header>

      <div className="flex-1 overflow-y-auto wa-scrollbar">
        <div className="flex flex-col items-center px-6 py-7 border-b-8 border-wa-search/60">
          <div className="relative">
            <UserAvatar
              src={conversation.groupIcon}
              name={conversation.groupName}
              isGroup
              size="2xl"
            />
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => iconInputRef.current?.click()}
                  className="absolute bottom-1 right-1 flex size-9 items-center justify-center rounded-full bg-wa-teal text-white shadow cursor-pointer"
                  title="Change group icon"
                >
                  <IoCameraOutline className="size-5" />
                </button>
                <input
                  ref={iconInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleIconChange}
                />
              </>
            )}
          </div>

          {editing ? (
            <div className="mt-4 w-full space-y-2">
              <Input
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Group name"
              />
              <textarea
                value={groupDesc}
                onChange={(e) => setGroupDesc(e.target.value)}
                placeholder="Group description..."
                rows={2}
                className="w-full rounded-lg bg-wa-search p-2.5 text-sm text-wa-text focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="rounded-full px-3 py-1 text-xs text-wa-text-secondary hover:bg-wa-hover"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveInfo}
                  className="flex items-center gap-1 rounded-full bg-wa-teal px-3 py-1 text-xs text-white cursor-pointer"
                >
                  <IoCheckmark className="size-3.5" /> Save
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4 text-center">
              <div className="flex items-center justify-center gap-2">
                <h4 className="text-xl font-medium text-wa-text">{conversation.groupName}</h4>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="rounded-full p-1 text-wa-icon hover:bg-wa-hover cursor-pointer"
                  >
                    <IoPencilOutline className="size-4" />
                  </button>
                )}
              </div>
              <p className="mt-0.5 text-xs text-wa-text-secondary">
                Group • {conversation.participants?.length || 0} members
              </p>
              {conversation.groupDescription && (
                <p className="mt-2 text-sm text-wa-text-secondary">
                  {conversation.groupDescription}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Members List */}
        <div className="py-3 border-b-8 border-wa-search/60">
          <div className="flex items-center justify-between px-5 pb-2">
            <span className="text-xs font-medium text-wa-text-secondary">
              {conversation.participants?.length || 0} members
            </span>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={openAddMembers}
              className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-wa-hover cursor-pointer"
            >
              <span className="flex size-10 items-center justify-center rounded-full bg-wa-teal text-white">
                <IoPersonAddOutline className="size-5" />
              </span>
              <span className="text-sm font-medium text-wa-text">Add member</span>
            </button>
          )}

          {(conversation.participants || []).map((member) => {
            const memberId = (member._id || member).toString();
            const isMemberAdmin = adminIds.has(memberId);
            const isSelf = memberId === myId;
            return (
              <div
                key={memberId}
                className="flex items-center gap-3 px-5 py-2.5 hover:bg-wa-hover/60"
              >
                <UserAvatar src={member.avatar} name={member.name} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-medium text-wa-text">
                      {isSelf ? "You" : member.name}
                    </p>
                    {isMemberAdmin && (
                      <span className="rounded bg-wa-teal/15 px-1.5 py-0.5 text-[10px] font-medium text-wa-teal">
                        Admin
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-wa-text-secondary">{member.about || member.email}</p>
                </div>

                {isAdmin && !isSelf && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        handleToggleAdmin(memberId, isMemberAdmin ? "demote" : "promote")
                      }
                      title={isMemberAdmin ? "Remove admin" : "Make group admin"}
                      className="rounded-full p-1.5 text-wa-icon hover:bg-wa-hover hover:text-wa-teal cursor-pointer"
                    >
                      <IoShieldCheckmarkOutline className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(memberId)}
                      title="Remove member"
                      className="rounded-full p-1.5 text-wa-icon hover:bg-wa-hover hover:text-wa-danger cursor-pointer"
                    >
                      <IoTrashOutline className="size-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Exit / Delete actions */}
        <div className="py-2">
          <button
            type="button"
            onClick={handleExit}
            className="flex w-full items-center gap-3 px-5 py-3 text-sm text-wa-danger hover:bg-wa-hover cursor-pointer"
          >
            <IoLogOutOutline className="size-5" />
            <span>Exit group</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={handleDeleteGroup}
              className="flex w-full items-center gap-3 px-5 py-3 text-sm text-wa-danger hover:bg-wa-hover cursor-pointer"
            >
              <IoTrashOutline className="size-5" />
              <span>Delete group</span>
            </button>
          )}
        </div>
      </div>

      {/* Add Members Dialog */}
      <Dialog open={addModalOpen} onOpenChange={setAddModalOpen}>
        <DialogContent className="max-w-sm p-0 overflow-hidden">
          <DialogHeader className="bg-wa-header px-4 py-3 border-b border-wa-border">
            <DialogTitle className="text-base">Add member</DialogTitle>
          </DialogHeader>
          <div className="p-3 border-b border-wa-border">
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter users..."
            />
          </div>
          <div className="max-h-64 overflow-y-auto wa-scrollbar">
            {searchResults
              .filter((u) => u.name.toLowerCase().includes(searchQuery.toLowerCase()))
              .map((u) => (
                <button
                  key={u._id}
                  type="button"
                  onClick={() => handleAddMember(u._id)}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-wa-hover cursor-pointer"
                >
                  <UserAvatar src={u.avatar} name={u.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-wa-text">{u.name}</p>
                    <p className="truncate text-xs text-wa-text-secondary">{u.email}</p>
                  </div>
                  <IoPersonAddOutline className="size-4 text-wa-teal" />
                </button>
              ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
