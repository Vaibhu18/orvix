import React from "react";
import { IoLinkOutline } from "react-icons/io5";

const URL_REGEX = /(https?:\/\/[^\s<]+)/gi;

export function LinkPreviewText({ text = "", isMine = false, inlineMeta = null }) {
  const parts = text.split(URL_REGEX);
  const firstUrl = parts.find((p) => /^https?:\/\//i.test(p));

  let hostname = "";
  if (firstUrl) {
    try {
      hostname = new URL(firstUrl).hostname.replace(/^www\./, "");
    } catch {
      hostname = "";
    }
  }

  return (
    <div className="space-y-1.5">
      {hostname && (
        <a
          href={firstUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`flex items-center gap-2.5 rounded-lg p-2 text-left transition-colors ${
            isMine
              ? "bg-black/10 hover:bg-black/15"
              : "bg-wa-search/80 hover:bg-wa-search"
          }`}
        >
          <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-wa-teal/20 text-wa-teal">
            <IoLinkOutline className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-semibold text-wa-text">{hostname}</p>
            <p className="truncate text-[11px] text-wa-text-secondary">{firstUrl}</p>
          </div>
        </a>
      )}

      <p className="whitespace-pre-wrap break-words text-[14.2px] leading-[19.5px]">
        {parts.map((part, idx) =>
          /^https?:\/\//i.test(part) ? (
            <a
              key={idx}
              href={part}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#027eb5] dark:text-[#53bdeb] underline-offset-2 hover:underline break-all"
            >
              {part}
            </a>
          ) : (
            <React.Fragment key={idx}>{part}</React.Fragment>
          )
        )}
        {inlineMeta && (
          <span
            aria-hidden="true"
            className="invisible inline-flex select-none items-center gap-1 whitespace-nowrap pl-2.5 align-bottom text-[11px] leading-none"
          >
            {inlineMeta}
          </span>
        )}
      </p>
    </div>
  );
}
