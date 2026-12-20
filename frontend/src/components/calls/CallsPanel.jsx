import React, { useEffect } from "react";
import { useAuthStore } from "@/store/useAuthStore";
import { useCallStore } from "@/store/useCallStore";
import { UserAvatar } from "@/components/common/UserAvatar";
import { formatCallTime, formatDuration } from "@/lib/formatters";
import { api } from "@/services/api";
import { toast } from "@/store/useToastStore";
import {
  IoCallOutline,
  IoVideocamOutline,
  IoArrowDownOutline,
  IoArrowUpOutline,
  IoTrashOutline,
} from "react-icons/io5";

export function CallsPanel() {
  const user = useAuthStore((s) => s.user);
  const myId = user?._id?.toString();
  const callLogs = useCallStore((s) => s.callLogs);
  const fetchCallLogs = useCallStore((s) => s.fetchCallLogs);
  const startCall = useCallStore((s) => s.handlers.startCall);

  useEffect(() => {
    fetchCallLogs();
  }, []);

  const handleClearLogs = async () => {
    try {
      await api.delete("/calls/clear/all");
      fetchCallLogs();
      toast.success("Call history cleared");
    } catch {
      toast.error("Failed to clear call history");
    }
  };

  const handleCallback = (log) => {
    const isOutgoing = log.callerId?._id?.toString() === myId;
    const targets = isOutgoing
      ? log.receiverIds || []
      : [log.callerId, ...(log.receiverIds || []).filter((r) => r._id?.toString() !== myId)];
    const validTargets = targets.filter((t) => t && t._id?.toString() !== myId);
    if (validTargets.length === 0) return;

    startCall?.({
      targetUsers: validTargets,
      conversationId: log.conversationId?._id || log.conversationId,
      callType: log.callType,
      isGroupCall: log.isGroupCall,
    });
  };

  return (
    <div className="flex h-full w-full flex-col bg-wa-panel">
      <header className="flex h-[60px] shrink-0 items-center justify-between px-4 pt-safe">
        <h1 className="text-[22px] font-bold text-wa-text">Calls</h1>
        {callLogs.length > 0 && (
          <button
            type="button"
            onClick={handleClearLogs}
            title="Clear call history"
            className="flex size-9 items-center justify-center rounded-full text-wa-icon hover:bg-wa-hover hover:text-wa-danger cursor-pointer"
          >
            <IoTrashOutline className="size-5" />
          </button>
        )}
      </header>

      <div className="flex-1 overflow-y-auto wa-scrollbar pb-24">
        {callLogs.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <IoCallOutline className="mb-3 size-12 text-wa-text-secondary/40" />
            <p className="text-sm text-wa-text-secondary">
              No recent calls. Start a voice or video call from any chat!
            </p>
          </div>
        ) : (
          callLogs.map((log) => {
            const isOutgoing = log.callerId?._id?.toString() === myId;
            const isMissed =
              !isOutgoing && (log.status === "missed" || log.status === "declined" || log.status === "ringing");
            const peer = log.isGroupCall
              ? null
              : isOutgoing
              ? log.receiverIds?.[0]
              : log.callerId;

            const title = log.isGroupCall
              ? log.conversationId?.groupName || "Group call"
              : peer?.name || "Unknown user";
            const avatar = log.isGroupCall ? log.conversationId?.groupIcon : peer?.avatar;

            return (
              <div
                key={log._id}
                className="flex items-center gap-3 px-4 py-2.5 transition hover:bg-wa-hover"
              >
                <UserAvatar src={avatar} name={title} isGroup={log.isGroupCall} size="lg" />
                <div className="min-w-0 flex-1 border-b border-wa-border pb-2.5">
                  <p
                    className={`truncate text-[15.5px] font-medium ${
                      isMissed ? "text-wa-danger" : "text-wa-text"
                    }`}
                  >
                    {title}
                  </p>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-wa-text-secondary">
                    {isOutgoing ? (
                      <IoArrowUpOutline className="size-3.5 text-wa-teal" />
                    ) : (
                      <IoArrowDownOutline
                        className={`size-3.5 ${isMissed ? "text-wa-danger" : "text-wa-teal"}`}
                      />
                    )}
                    <span>
                      {isOutgoing
                        ? "Outgoing"
                        : isMissed
                        ? "Missed"
                        : "Incoming"}{" "}
                      • {formatCallTime(log.startedAt)}
                      {log.duration > 0 ? ` (${formatDuration(log.duration)})` : ""}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleCallback(log)}
                  title={`Call back (${log.callType})`}
                  className="flex size-10 shrink-0 items-center justify-center rounded-full text-wa-teal hover:bg-wa-teal/10 cursor-pointer"
                >
                  {log.callType === "video" ? (
                    <IoVideocamOutline className="size-5" />
                  ) : (
                    <IoCallOutline className="size-5" />
                  )}
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
