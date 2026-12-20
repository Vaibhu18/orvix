import React, { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * Orvix Brand Logo & Wordmark
 * Emerald-to-mint rounded chat bubble enclosing a crisp geometric orbital-ring "O"
 * and glowing planet node.
 *
 * Variants:
 * - "gradient" (default): emerald-to-mint gradient bubble with cutout orbital "O"
 * - "mono": single-color currentColor bubble with true cutout orbital "O"
 * - "full": icon + styled "Orvix" wordmark lockup
 * - "wordmark": styled "Orvix" text icon only
 */
export function OrvixLogo({
  variant = "gradient",
  mono = false,
  className,
  iconClassName,
  textClassName,
}) {
  const uid = useId().replace(/:/g, "");
  const gradId = `orvix-grad-${uid}`;
  const maskId = `orvix-mask-${uid}`;

  const useMono = mono || variant === "mono";

  const renderGlyph = (sizeClass) => (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0", sizeClass)}
      aria-label="Orvix logo"
    >
      <defs>
        {!useMono && (
          <linearGradient
            id={gradId}
            x1="10"
            y1="20"
            x2="92"
            y2="75"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#0088F8" />
            <stop offset="45%" stopColor="#2040F0" />
            <stop offset="100%" stopColor="#7818F8" />
          </linearGradient>
        )}
        <mask id={maskId}>
          <rect width="100" height="100" fill="white" />
          <circle cx="51" cy="48" r="21" stroke="black" strokeWidth="5.6" fill="none" />
          <ellipse
            cx="51"
            cy="48"
            rx="28"
            ry="11.5"
            transform="rotate(-38 51 48)"
            stroke="black"
            strokeWidth="5.2"
            fill="none"
          />
          <circle cx="59" cy="56" r="8.2" fill="white" />
          <circle cx="59" cy="56" r="5" fill="black" />
        </mask>
      </defs>

      <path
        d="M50 8H52C74.5 8 92 24.5 92 47V49C92 71.5 74.5 88 52 88H49C41.5 88 34.8 86.2 29 83.2L15.2 88.2C12.3 89.2 9.8 86.6 10.9 83.7L16.5 70C12.8 63.8 10 56.6 10 49V47C10 24.5 27.5 8 50 8Z"
        fill={useMono ? "currentColor" : `url(#${gradId})`}
        mask={`url(#${maskId})`}
      />
    </svg>
  );

  const wordmark = (
    <span
      className={cn(
        "font-bold tracking-[-0.03em] leading-none select-none",
        textClassName
      )}
    >
      Orvix
    </span>
  );

  if (variant === "wordmark") {
    return (
      <span className={cn("inline-flex items-center", className)}>
        {wordmark}
      </span>
    );
  }

  if (variant === "full") {
    return (
      <span className={cn("inline-flex items-center gap-2", className)}>
        {renderGlyph(iconClassName || "size-9")}
        {wordmark}
      </span>
    );
  }

  return renderGlyph(className || "size-9");
}
