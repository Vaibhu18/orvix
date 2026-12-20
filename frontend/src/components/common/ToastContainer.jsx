import React from "react";
import { useToastStore } from "@/store/useToastStore";
import { IoCheckmarkCircle, IoAlertCircle, IoInformationCircle, IoClose } from "react-icons/io5";

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const removeToast = useToastStore((s) => s.removeToast);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-[76px] left-1/2 z-[100] flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-col items-center gap-2 md:bottom-6">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-[#e5e0fa] bg-white/95 px-4 py-2 text-[13.5px] font-medium text-[#11102B] shadow-[0_10px_28px_rgba(17,16,43,0.16)] backdrop-blur-md dark:border-white/[0.10] dark:bg-[#1b1b21]/95 dark:text-[#f4f4f5] dark:shadow-[0_10px_30px_rgba(0,0,0,0.45)]"
        >
          {t.type === "success" && (
            <IoCheckmarkCircle className="size-[18px] shrink-0 text-[#0088F8]" />
          )}
          {t.type === "error" && (
            <IoAlertCircle className="size-[18px] shrink-0 text-[#f15c6d]" />
          )}
          {t.type === "info" && (
            <IoInformationCircle className="size-[18px] shrink-0 text-[#7818F8]" />
          )}
          <span className="truncate whitespace-nowrap max-w-[calc(100vw-7rem)] sm:max-w-sm">
            {t.message}
          </span>
          <button
            type="button"
            onClick={() => removeToast(t.id)}
            className="ml-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-wa-text-secondary transition hover:bg-wa-hover hover:text-wa-text cursor-pointer"
            aria-label="Dismiss notification"
          >
            <IoClose className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
