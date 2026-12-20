import React from "react";
import { IoCheckmark, IoCheckmarkDone, IoTimeOutline } from "react-icons/io5";
import { cn } from "@/lib/utils";

export function MessageTicks({ status = "sent", className }) {
  if (status === "sending") {
    return <IoTimeOutline className={cn("size-[13px] shrink-0 text-wa-bubble-meta opacity-80", className)} />;
  }
  if (status === "read") {
    return <IoCheckmarkDone className={cn("size-[15px] shrink-0 text-[#53bdeb]", className)} />;
  }
  if (status === "delivered") {
    return <IoCheckmarkDone className={cn("size-[15px] shrink-0 text-wa-bubble-meta", className)} />;
  }
  return <IoCheckmark className={cn("size-[15px] shrink-0 text-wa-bubble-meta", className)} />;
}
