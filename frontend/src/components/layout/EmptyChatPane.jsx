import React from "react";
import { OrvixLogo } from "@/components/common/OrvixLogo";
import { IoLockClosedOutline } from "react-icons/io5";

export function EmptyChatPane() {
  return (
    <div className="relative hidden md:flex flex-1 flex-col items-center justify-center border-b-[4px] border-b-[#7818F8] bg-wa-header/40 wa-empty-pane px-8 text-center select-none">
      <div className="mb-5 flex items-center justify-center">
        <OrvixLogo className="size-24 drop-shadow-lg" />
      </div>
      <OrvixLogo
        variant="wordmark"
        textClassName="text-[36px] font-bold text-wa-text"
      />
      <p className="mt-3 max-w-md text-[14px] leading-relaxed text-wa-text-secondary">
        Send and receive messages in real time with voice notes, view-once media, status updates,
        and crystal-clear WebRTC voice &amp; video calls.
      </p>
      <div className="absolute bottom-8 left-0 right-0 flex items-center justify-center gap-1.5 px-6 text-[12px] text-wa-text-secondary">
        <IoLockClosedOutline className="size-3.5" />
        <span>Your personal messages stay synced across desktop &amp; mobile</span>
      </div>
    </div>
  );
}
