import React from "react";
import { getInitials } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { MdGroup } from "react-icons/md";

const COLORS = [
  "bg-emerald-600",
  "bg-teal-600",
  "bg-sky-600",
  "bg-indigo-600",
  "bg-violet-600",
  "bg-rose-600",
  "bg-amber-600",
  "bg-cyan-600",
];

function getColorForName(name = "") {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return COLORS[Math.abs(hash) % COLORS.length];
}

export function UserAvatar({
  src,
  name = "",
  size = "md",
  isOnline = false,
  isGroup = false,
  className,
  showOnlineDot = false,
}) {
  const [imgError, setImgError] = React.useState(false);

  React.useEffect(() => {
    setImgError(false);
  }, [src]);

  const sizeClasses = {
    xs: "size-6 text-[10px]",
    sm: "size-8 text-xs",
    md: "size-10 text-sm",
    lg: "size-12 text-base",
    xl: "size-20 text-2xl",
    "2xl": "size-36 text-5xl",
  };

  return (
    <div className={cn("relative inline-flex shrink-0 items-center justify-center rounded-full", sizeClasses[size], className)}>
      {src && !imgError ? (
        <img
          src={src}
          alt={name}
          onError={() => setImgError(true)}
          className="h-full w-full rounded-full object-cover"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div
          className={cn(
            "flex h-full w-full items-center justify-center rounded-full font-medium text-white select-none",
            isGroup ? "bg-[#607d8b]" : getColorForName(name)
          )}
        >
          {isGroup ? <MdGroup className="h-[55%] w-[55%]" /> : getInitials(name)}
        </div>
      )}
      {showOnlineDot && isOnline && (
        <span className="absolute bottom-0 right-0 size-2.5 rounded-full border-2 border-wa-panel bg-[#0088F8]" />
      )}
    </div>
  );
}
