import React from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/common/UserAvatar";
import { useAuthStore } from "@/store/useAuthStore";

export function ReactionsPopover({ open, onOpenChange, reactions = [], onRemove }) {
  const myId = useAuthStore((s) => s.user?._id?.toString());

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xs p-0 overflow-hidden">
        <DialogHeader className="border-b border-wa-border bg-wa-header px-4 py-3">
          <DialogTitle className="text-base">{reactions.length} reaction{reactions.length === 1 ? "" : "s"}</DialogTitle>
        </DialogHeader>
        <div className="max-h-72 overflow-y-auto wa-scrollbar divide-y divide-wa-border">
          {reactions.map((r, i) => {
            const uid = (r.userId?._id || r.userId || "").toString();
            const isMine = uid === myId;
            return (
              <div key={i} className="flex items-center gap-3 px-4 py-2.5">
                <UserAvatar src={r.userId?.avatar} name={r.userId?.name || "User"} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-wa-text">
                    {isMine ? "You" : r.userId?.name || "User"}
                  </p>
                  {isMine && (
                    <button
                      type="button"
                      onClick={() => {
                        onRemove?.(r.emoji);
                        onOpenChange(false);
                      }}
                      className="text-[11px] text-wa-text-secondary hover:text-wa-danger cursor-pointer"
                    >
                      Click to remove
                    </button>
                  )}
                </div>
                <span className="text-xl">{r.emoji}</span>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
