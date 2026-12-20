import React from "react";
import { useCallStore } from "@/store/useCallStore";
import { UserAvatar } from "@/components/common/UserAvatar";
import { IoCall, IoClose, IoVideocam } from "react-icons/io5";

export function IncomingCallModal() {
  const incomingCall = useCallStore((s) => s.incomingCall);
  const acceptCall = useCallStore((s) => s.handlers.acceptCall);
  const declineCall = useCallStore((s) => s.handlers.declineCall);

  if (!incomingCall) return null;

  const isVideo = incomingCall.callType === "video";

  return (
    <div className="fixed inset-x-0 top-4 z-[90] mx-auto w-[calc(100%-2rem)] max-w-sm overflow-hidden rounded-2xl border border-white/10 bg-[#202c33] p-5 text-white shadow-2xl">
      <div className="flex items-center gap-4">
        <div className="relative">
          <span className="absolute inset-0 rounded-full bg-[#7818F8]/40 wa-ring-pulse" />
          <UserAvatar
            src={incomingCall.caller?.avatar}
            name={incomingCall.caller?.name || "Caller"}
            size="lg"
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-medium">{incomingCall.caller?.name || "Unknown"}</p>
          <p className="text-xs text-white/70">
            Incoming {incomingCall.isGroupCall ? "group " : ""}
            {isVideo ? "video" : "voice"} call...
          </p>
        </div>
      </div>

      <div className="mt-5 flex items-center justify-around gap-4">
        <button
          type="button"
          onClick={() => declineCall?.()}
          className="flex flex-1 items-center justify-center gap-2 rounded-full bg-[#ea0038] py-2.5 text-sm font-medium text-white shadow transition hover:opacity-90 cursor-pointer"
        >
          <IoClose className="size-5" />
          <span>Decline</span>
        </button>
        <button
          type="button"
          onClick={() => acceptCall?.()}
          className="flex flex-1 items-center justify-center gap-2 rounded-full orvix-gradient py-2.5 text-sm font-medium text-white shadow transition hover:brightness-110 cursor-pointer"
        >
          {isVideo ? <IoVideocam className="size-5" /> : <IoCall className="size-5" />}
          <span>Accept</span>
        </button>
      </div>
    </div>
  );
}
