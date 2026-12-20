import React from "react";
import { useAuthStore } from "@/store/useAuthStore";
import { useStatusStore } from "@/store/useStatusStore";
import { useUIStore } from "@/store/useUIStore";
import { UserAvatar } from "@/components/common/UserAvatar";
import { formatStatusTime } from "@/lib/formatters";
import { IoAdd, IoPencil } from "react-icons/io5";

export function StatusPanel() {
  const user = useAuthStore((s) => s.user);
  const myStatuses = useStatusStore((s) => s.myStatuses);
  const others = useStatusStore((s) => s.others);
  const openViewer = useStatusStore((s) => s.openViewer);
  const setCreateStatusOpen = useUIStore((s) => s.setCreateStatusOpen);

  const recentUnviewed = others.filter((g) => g.hasUnviewed);
  const viewed = others.filter((g) => !g.hasUnviewed);

  const latestMy = myStatuses[myStatuses.length - 1];

  return (
    <div className="relative flex h-full w-full flex-col bg-wa-panel">
      <header className="flex h-[60px] shrink-0 items-center justify-between px-4 pt-safe">
        <h1 className="text-[22px] font-bold text-wa-text">Status</h1>
        <button
          type="button"
          onClick={() => setCreateStatusOpen(true)}
          title="Add status"
          className="flex size-9 items-center justify-center rounded-full text-wa-icon hover:bg-wa-hover hover:text-wa-text cursor-pointer"
        >
          <IoAdd className="size-6" />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto wa-scrollbar pb-24">
        {/* My Status */}
        <div
          onClick={() => {
            if (myStatuses.length > 0) {
              openViewer({ user, statuses: myStatuses, isMine: true, initialIndex: 0 });
            } else {
              setCreateStatusOpen(true);
            }
          }}
          className="flex cursor-pointer items-center gap-3.5 px-4 py-3 transition hover:bg-wa-hover"
        >
          <div className="relative">
            <div
              className={`flex items-center justify-center rounded-full p-[2px] ${
                myStatuses.length > 0 ? "ring-2 ring-wa-teal" : ""
              }`}
            >
              <UserAvatar src={user?.avatar} name={user?.name} size="lg" />
            </div>
            {myStatuses.length === 0 && (
              <span className="absolute -bottom-0.5 -right-0.5 flex size-5 items-center justify-center rounded-full border-2 border-wa-panel bg-wa-teal text-white">
                <IoAdd className="size-3.5" />
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[16px] font-medium text-wa-text">My status</p>
            <p className="truncate text-[13px] text-wa-text-secondary">
              {latestMy
                ? `${myStatuses.length} update${myStatuses.length > 1 ? "s" : ""} • ${formatStatusTime(latestMy.createdAt)}`
                : "Click to add status update"}
            </p>
          </div>
        </div>

        {/* Recent Updates */}
        {recentUnviewed.length > 0 && (
          <div className="mt-2">
            <p className="px-4 py-2 text-[12px] font-semibold uppercase tracking-wide text-wa-teal">
              Recent
            </p>
            {recentUnviewed.map((group) => (
              <button
                key={group.user._id}
                type="button"
                onClick={() =>
                  openViewer({
                    user: group.user,
                    statuses: group.statuses,
                    isMine: false,
                    initialIndex: 0,
                  })
                }
                className="flex w-full items-center gap-3.5 px-4 py-2.5 text-left transition hover:bg-wa-hover cursor-pointer"
              >
                <div className="flex items-center justify-center rounded-full p-[2px] ring-2 ring-wa-teal">
                  <UserAvatar src={group.user.avatar} name={group.user.name} size="lg" />
                </div>
                <div className="min-w-0 flex-1 border-b border-wa-border pb-2.5">
                  <p className="truncate text-[15.5px] font-medium text-wa-text">
                    {group.user.name}
                  </p>
                  <p className="text-[12.5px] text-wa-text-secondary">
                    {formatStatusTime(group.latestAt)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Viewed Updates */}
        {viewed.length > 0 && (
          <div className="mt-2">
            <p className="px-4 py-2 text-[12px] font-semibold uppercase tracking-wide text-wa-text-secondary">
              Viewed
            </p>
            {viewed.map((group) => (
              <button
                key={group.user._id}
                type="button"
                onClick={() =>
                  openViewer({
                    user: group.user,
                    statuses: group.statuses,
                    isMine: false,
                    initialIndex: 0,
                  })
                }
                className="flex w-full items-center gap-3.5 px-4 py-2.5 text-left transition hover:bg-wa-hover cursor-pointer"
              >
                <div className="flex items-center justify-center rounded-full p-[2px] ring-2 ring-wa-text-secondary/40">
                  <UserAvatar src={group.user.avatar} name={group.user.name} size="lg" />
                </div>
                <div className="min-w-0 flex-1 border-b border-wa-border pb-2.5">
                  <p className="truncate text-[15.5px] text-wa-text">{group.user.name}</p>
                  <p className="text-[12.5px] text-wa-text-secondary">
                    {formatStatusTime(group.latestAt)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}

        {others.length === 0 && myStatuses.length === 0 && (
          <p className="px-6 py-10 text-center text-xs text-wa-text-secondary">
            Status updates disappear automatically after 24 hours.
          </p>
        )}
      </div>

      {/* Mobile FAB for new status */}
      <button
        type="button"
        onClick={() => setCreateStatusOpen(true)}
        className="flex md:hidden fixed bottom-20 right-4 z-20 size-14 items-center justify-center rounded-2xl bg-wa-teal text-white shadow-lg"
        title="New status"
      >
        <IoPencil className="size-6" />
      </button>
    </div>
  );
}
