import React, { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/common/UserAvatar";
import { api } from "@/services/api";
import { useCallStore } from "@/store/useCallStore";
import { IoPersonAddOutline } from "react-icons/io5";

export function AddParticipantModal({ open, onOpenChange }) {
  const activeCall = useCallStore((s) => s.activeCall);
  const addParticipant = useCallStore((s) => s.handlers.addParticipant);
  const [users, setUsers] = useState([]);

  useEffect(() => {
    if (!open) return;
    api
      .get("/users/search", { params: { q: "" } })
      .then(({ data }) => {
        const existing = new Set((activeCall?.participants || []).map((p) => p._id?.toString()));
        setUsers((data.users || []).filter((u) => !existing.has(u._id)));
      })
      .catch(() => {});
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm p-0 overflow-hidden">
        <DialogHeader className="bg-wa-header px-4 py-3 border-b border-wa-border">
          <DialogTitle className="text-base">Add participant to call</DialogTitle>
        </DialogHeader>
        <div className="max-h-72 overflow-y-auto wa-scrollbar">
          {users.length === 0 ? (
            <p className="p-6 text-center text-sm text-wa-text-secondary">
              No other users available.
            </p>
          ) : (
            users.map((u) => (
              <button
                key={u._id}
                type="button"
                onClick={() => {
                  addParticipant?.(u);
                  onOpenChange(false);
                }}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-wa-hover cursor-pointer"
              >
                <UserAvatar src={u.avatar} name={u.name} size="sm" isOnline={u.isOnline} showOnlineDot />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-wa-text">{u.name}</p>
                  <p className="truncate text-xs text-wa-text-secondary">{u.email}</p>
                </div>
                <IoPersonAddOutline className="size-4 text-wa-teal" />
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
