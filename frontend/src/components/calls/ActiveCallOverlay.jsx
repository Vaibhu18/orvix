import React, { useEffect, useRef, useState } from "react";
import { useCallStore } from "@/store/useCallStore";
import { UserAvatar } from "@/components/common/UserAvatar";
import { AddParticipantModal } from "./AddParticipantModal";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { formatDuration } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import {
  IoMic,
  IoMicOff,
  IoVideocam,
  IoVideocamOff,
  IoVolumeHigh,
  IoVolumeMute,
  IoCameraReverseOutline,
  IoDesktopOutline,
  IoSettingsOutline,
  IoPersonAddOutline,
  IoCall,
  IoContractOutline,
  IoExpandOutline,
  IoRemove,
  IoOpenOutline,
  IoSwapHorizontal,
  IoChevronDown,
  IoEllipsisVertical,
  IoLockClosedOutline,
} from "react-icons/io5";

/**
 * Persistent remote audio sink — stays mounted across minimized, popup, and
 * maximized view transitions so audio NEVER cuts out when minimizing to chat.
 */
function PersistentRemoteAudio({ remoteEntries, audioOutputId, muted }) {
  return (
    <div className="sr-only" aria-hidden="true">
      {remoteEntries.map(([peerId, stream]) => (
        <audio
          key={peerId}
          autoPlay
          playsInline
          muted={muted}
          ref={(el) => {
            if (!el) return;
            if (el.srcObject !== stream) el.srcObject = stream;
            if (audioOutputId && typeof el.setSinkId === "function") {
              el.setSinkId(audioOutputId).catch(() => {});
            }
            el.play?.().catch(() => {});
          }}
        />
      ))}
    </div>
  );
}

function RemoteVideoTile({ stream, user, mediaState, compact = false, showName = true }) {
  const videoRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !stream) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    el.play?.().catch(() => {});
  }, [stream]);

  const hasVideo = stream?.getVideoTracks()?.length > 0 && mediaState?.videoEnabled !== false;

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-[12px] bg-[#1c1d20]">
      {/* Muted here because PersistentRemoteAudio plays the single audio stream seamlessly */}
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        className={cn("h-full w-full object-cover", !hasVideo && "hidden")}
      />
      {!hasVideo && (
        <div className="flex flex-col items-center gap-2">
          <UserAvatar
            src={user?.avatar}
            name={user?.name || "User"}
            size={compact ? "lg" : "2xl"}
          />
          {!compact && (
            <span className="text-base font-medium text-white">{user?.name || "Participant"}</span>
          )}
        </div>
      )}
      {showName && !compact && (
        <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] text-white backdrop-blur-sm">
          <span className="max-w-[140px] truncate">{user?.name || "Participant"}</span>
          {mediaState?.audioEnabled === false && <IoMicOff className="size-3 text-rose-400" />}
        </div>
      )}
    </div>
  );
}

function SignalBars({ quality }) {
  return (
    <span title={`Network quality: ${quality}`} className="inline-flex h-2.5 items-end gap-[2px]">
      <span
        className={cn(
          "h-1.5 w-[2.5px] rounded-full",
          quality === "poor"
            ? "bg-amber-400"
            : quality === "fair"
            ? "bg-yellow-300"
            : "bg-[#0088F8]"
        )}
      />
      <span
        className={cn(
          "h-2 w-[2.5px] rounded-full",
          quality === "poor"
            ? "bg-white/25"
            : quality === "fair"
            ? "bg-yellow-300"
            : "bg-[#0088F8]"
        )}
      />
      <span
        className={cn(
          "h-2.5 w-[2.5px] rounded-full",
          quality === "good" ? "bg-[#0088F8]" : "bg-white/25"
        )}
      />
    </span>
  );
}

export function ActiveCallOverlay() {
  const activeCall = useCallStore((s) => s.activeCall);
  const callViewMode = useCallStore((s) => s.callViewMode);
  const setCallViewMode = useCallStore((s) => s.setCallViewMode);
  const localStream = useCallStore((s) => s.localStream);
  const screenStream = useCallStore((s) => s.screenStream);
  const remoteStreams = useCallStore((s) => s.remoteStreams);
  const remoteMediaStates = useCallStore((s) => s.remoteMediaStates);

  const audioEnabled = useCallStore((s) => s.audioEnabled);
  const videoEnabled = useCallStore((s) => s.videoEnabled);
  const screenSharing = useCallStore((s) => s.screenSharing);
  const noiseSuppression = useCallStore((s) => s.noiseSuppression);
  const networkQuality = useCallStore((s) => s.networkQuality);
  const facingMode = useCallStore((s) => s.facingMode);
  const selectedAudioInput = useCallStore((s) => s.selectedAudioInput);
  const selectedVideoInput = useCallStore((s) => s.selectedVideoInput);
  const selectedAudioOutput = useCallStore((s) => s.selectedAudioOutput);

  const handlers = useCallStore((s) => s.handlers);

  const [elapsed, setElapsed] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [devices, setDevices] = useState({ audioIn: [], videoIn: [], audioOut: [] });
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [swappedView, setSwappedView] = useState(false);

  // Draggable PiP coordinates (anchored from bottom-right like WhatsApp Desktop!)
  const [pipOffset, setPipOffset] = useState({ right: 10, bottom: 10 });
  const pipDragRef = useRef(null);

  // Draggable popup window coordinates (anchored from top-left for intuitive upper placement)
  const [popupPos, setPopupPos] = useState({ left: 120, top: 68 });
  const popupDragRef = useRef(null);

  useEffect(() => {
    if (activeCall?.callId) {
      const vw = window.innerWidth;
      const isMobile = vw < 768;
      const popW = isMobile ? Math.min(vw - 24, 340) : 440;
      setPopupPos({
        left: isMobile ? Math.max(12, (vw - popW) / 2) : Math.max(24, vw - popW - 28),
        top: isMobile ? 64 : 68,
      });
      setPipOffset({ right: 10, bottom: 10 });
      setSwappedView(false);
      setSettingsOpen(false);
    }
  }, [activeCall?.callId]);

  useEffect(() => {
    if (!activeCall || activeCall.status !== "connected") {
      setElapsed(0);
      return;
    }
    const base = activeCall.connectedAt || Date.now();
    const tick = () => setElapsed(Math.floor((Date.now() - base) / 1000));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [activeCall?.status, activeCall?.connectedAt]);

  // Enumerate devices for quick split-pill menus & settings panel
  useEffect(() => {
    if (!activeCall || !navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((list) => {
        setDevices({
          audioIn: list.filter((d) => d.kind === "audioinput"),
          videoIn: list.filter((d) => d.kind === "videoinput"),
          audioOut: list.filter((d) => d.kind === "audiooutput"),
        });
      })
      .catch(() => {});
  }, [activeCall?.callId, settingsOpen]);

  // Global drag handler for popup card & bottom-right PiP
  useEffect(() => {
    const onPointerMove = (e) => {
      if (popupDragRef.current) {
        const { startX, startY, initLeft, initTop, width, height } = popupDragRef.current;
        const maxLeft = Math.max(8, window.innerWidth - width - 8);
        const maxTop = Math.max(8, window.innerHeight - height - 8);
        setPopupPos({
          left: Math.min(maxLeft, Math.max(8, initLeft + (e.clientX - startX))),
          top: Math.min(maxTop, Math.max(8, initTop + (e.clientY - startY))),
        });
      }
      if (pipDragRef.current) {
        const { startX, startY, initRight, initBottom } = pipDragRef.current;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (Math.hypot(dx, dy) > 6) {
          pipDragRef.current.moved = true;
        }
        setPipOffset({
          right: Math.max(6, initRight - dx),
          bottom: Math.max(6, initBottom - dy),
        });
      }
    };
    const onPointerUp = () => {
      if (pipDragRef.current && !pipDragRef.current.moved && pipDragRef.current.canSwap) {
        setSwappedView((v) => !v);
      }
      popupDragRef.current = null;
      pipDragRef.current = null;
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  if (!activeCall) return null;

  const isVideo = activeCall.callType === "video";
  const isPopup = callViewMode === "popup";
  const isMaximized = callViewMode === "maximized";
  const isMinimized = callViewMode === "minimized";

  const remoteEntries = Object.entries(remoteStreams);
  const primaryPeer = activeCall.remoteUser || activeCall.participants?.[0];
  const primaryPeerId = remoteEntries[0]?.[0];
  const primaryPeerState = primaryPeerId ? remoteMediaStates[primaryPeerId] : null;
  const localMediaStream = screenSharing && screenStream ? screenStream : localStream;
  const shouldMirrorLocal = !screenSharing && facingMode !== "environment";
  const isSwapped = isVideo && swappedView && remoteEntries.length <= 1;

  const statusText =
    activeCall.status === "connected"
      ? formatDuration(elapsed)
      : activeCall.status === "ringing"
      ? "Ringing..."
      : "Calling...";

  const attachLocalVideo = (el) => {
    if (!el) return;
    if (localMediaStream && el.srcObject !== localMediaStream) {
      el.srcObject = localMediaStream;
    }
    el.play?.().catch(() => {});
  };

  const handlePopupDragStart = (e) => {
    if (!isPopup || e.target.closest("button")) return;
    const card = e.currentTarget.closest("[data-call-popup]");
    const rect = card?.getBoundingClientRect();
    popupDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initLeft: popupPos.left,
      initTop: popupPos.top,
      width: rect?.width || 440,
      height: rect?.height || 360,
    };
  };

  const handlePipDragStart = (e) => {
    e.stopPropagation();
    pipDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initRight: pipOffset.right,
      initBottom: pipOffset.bottom,
      moved: false,
      canSwap: remoteEntries.length === 1,
    };
  };

  return (
    <>
      {/* Always-mounted remote audio sink so audio NEVER drops on minimize/swap */}
      <PersistentRemoteAudio
        remoteEntries={remoteEntries}
        audioOutputId={selectedAudioOutput}
        muted={speakerMuted}
      />

      {isMinimized ? (
        /* Compact Minimized Floating Call Bar */
        <div className="fixed bottom-[76px] right-3 z-[85] flex items-center gap-2.5 rounded-full border border-white/10 bg-[#18181d]/95 p-2 pr-2.5 text-white shadow-[0_12px_36px_rgba(0,0,0,0.6)] backdrop-blur-md md:bottom-6 md:right-6">
          <button
            type="button"
            onClick={() => setCallViewMode("popup")}
            className="flex min-w-0 items-center gap-2.5 text-left cursor-pointer"
            title="Restore call popup"
          >
            <div className="relative shrink-0">
              {activeCall.status !== "connected" && (
                <span className="absolute -inset-0.5 rounded-full bg-[#7818F8]/40 wa-ring-pulse" />
              )}
              <UserAvatar src={primaryPeer?.avatar} name={primaryPeer?.name || "Call"} size="md" />
            </div>
            <div className="min-w-0 max-w-[130px] pr-1">
              <p className="truncate text-[13.5px] font-medium leading-tight">
                {activeCall.isGroupCall ? "Group call" : primaryPeer?.name || "Call"}
              </p>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#60b4ff] tabular-nums">
                <span>{statusText}</span>
                {activeCall.status === "connected" && <SignalBars quality={networkQuality} />}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handlers.toggleAudio?.()}
            title={audioEnabled ? "Mute mic" : "Unmute mic"}
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-full transition cursor-pointer",
              audioEnabled ? "bg-white/12 hover:bg-white/22" : "bg-white text-[#111114]"
            )}
          >
            {audioEnabled ? <IoMic className="size-4" /> : <IoMicOff className="size-4" />}
          </button>

          <button
            type="button"
            onClick={() => setCallViewMode("popup")}
            title="Open popup"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/12 text-white/90 hover:bg-white/22 cursor-pointer"
          >
            <IoOpenOutline className="size-4" />
          </button>

          <button
            type="button"
            onClick={() => setCallViewMode("maximized")}
            title="Maximize"
            className="hidden sm:flex size-8 shrink-0 items-center justify-center rounded-full bg-white/12 text-white/90 hover:bg-white/22 cursor-pointer"
          >
            <IoExpandOutline className="size-4" />
          </button>

          <button
            type="button"
            onClick={() => handlers.endCall?.()}
            title="End call"
            className="flex h-8 w-11 shrink-0 items-center justify-center rounded-full bg-[#ea0038] text-white hover:brightness-110 cursor-pointer"
          >
            <IoCall className="size-4 rotate-[135deg]" />
          </button>
        </div>
      ) : (
        /* Sleek Floating Popup Card (default) OR Fullscreen Maximized Overlay */
        <div
          data-call-popup
          style={
            isPopup
              ? { left: `${popupPos.left}px`, top: `${popupPos.top}px` }
              : undefined
          }
          className={cn(
            "fixed z-[85] flex flex-col overflow-hidden text-white select-none",
            isMaximized
              ? "inset-0 bg-[#0d0d10]"
              : cn(
                  "rounded-[18px] border border-white/[0.09] bg-[#16171a] shadow-[0_22px_60px_rgba(0,0,0,0.72)]",
                  isVideo
                    ? "w-[min(94vw,350px)] sm:w-[440px] lg:w-[480px]"
                    : "w-[min(90vw,310px)] sm:w-[340px]"
                )
          )}
        >
          {/* Minimal Draggable Top Bar */}
          <div
            onPointerDown={handlePopupDragStart}
            className={cn(
              "z-20 flex shrink-0 items-center justify-between px-3",
              isMaximized
                ? "h-14 border-b border-white/[0.06] bg-[#111114] px-4"
                : "h-10 cursor-grab active:cursor-grabbing"
            )}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2 pr-2">
              {primaryPeerState?.audioEnabled === false && (
                <IoMicOff className="size-4 shrink-0 text-white/75" title="Muted" />
              )}
              <span className="truncate text-[13px] font-medium text-white/90">
                {activeCall.isGroupCall
                  ? `Group ${isVideo ? "Video" : "Voice"} Call`
                  : primaryPeer?.name}
              </span>
              <span className="shrink-0 text-[11.5px] text-white/55 tabular-nums">
                {statusText}
              </span>
              {activeCall.status === "connected" && <SignalBars quality={networkQuality} />}
            </div>

            <div className="flex shrink-0 items-center gap-0.5 text-white/70">
              <span
                className="hidden sm:flex size-7 items-center justify-center opacity-70"
                title="Protected peer-to-peer WebRTC call"
              >
                <IoLockClosedOutline className="size-3.5" />
              </span>
              <button
                type="button"
                onClick={() => setCallViewMode("minimized")}
                className="flex size-7 items-center justify-center rounded-full hover:bg-white/10 hover:text-white cursor-pointer"
                title="Minimize"
              >
                <IoRemove className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setCallViewMode(isMaximized ? "popup" : "maximized")}
                className="flex size-7 items-center justify-center rounded-full hover:bg-white/10 hover:text-white cursor-pointer"
                title={isMaximized ? "Restore popup" : "Maximize"}
              >
                {isMaximized ? (
                  <IoContractOutline className="size-3.5" />
                ) : (
                  <IoExpandOutline className="size-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Main Video / Voice Stage */}
          <div
            className={cn(
              "relative flex items-center justify-center overflow-hidden",
              isMaximized
                ? "min-h-0 flex-1 p-3"
                : isVideo
                ? "mx-2.5 aspect-[16/10] w-auto rounded-[12px] bg-[#1c1d20]"
                : "mx-2.5 h-[220px] rounded-[12px] bg-[#1c1d20]"
            )}
          >
            {isVideo && (isSwapped || remoteEntries.length === 0) && localMediaStream ? (
              <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-[12px] bg-[#1c1d20]">
                <video
                  ref={attachLocalVideo}
                  autoPlay
                  muted
                  playsInline
                  className={cn(
                    "h-full w-full object-cover",
                    shouldMirrorLocal && "scale-x-[-1]",
                    !videoEnabled && !screenSharing && "hidden"
                  )}
                />
                {!videoEnabled && !screenSharing && (
                  <div className="flex flex-col items-center gap-2 text-white/65">
                    <IoVideocamOff className="size-9" />
                    <span className="text-xs">Camera off</span>
                  </div>
                )}
              </div>
            ) : isVideo && remoteEntries.length > 0 ? (
              <div
                className={cn(
                  "grid h-full w-full gap-1.5",
                  remoteEntries.length === 1 && "grid-cols-1",
                  remoteEntries.length === 2 &&
                    (isMaximized ? "grid-cols-1 md:grid-cols-2" : "grid-cols-2"),
                  remoteEntries.length >= 3 && "grid-cols-2"
                )}
              >
                {remoteEntries.map(([peerId, stream]) => {
                  const peerUser =
                    activeCall.participants?.find((p) => p._id === peerId) || primaryPeer;
                  return (
                    <RemoteVideoTile
                      key={peerId}
                      stream={stream}
                      user={peerUser}
                      mediaState={remoteMediaStates[peerId]}
                      compact={isPopup}
                      showName={remoteEntries.length > 1 || isMaximized}
                    />
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 px-4 text-center">
                <div className="relative">
                  {activeCall.status !== "connected" && (
                    <span className="absolute -inset-3 rounded-full bg-[#7818F8]/35 wa-ring-pulse" />
                  )}
                  <UserAvatar
                    src={primaryPeer?.avatar}
                    name={primaryPeer?.name || "User"}
                    size={isPopup ? "xl" : "2xl"}
                    className="ring-4 ring-white/10"
                  />
                </div>
                <p className="text-xs text-white/65">{statusText}</p>
              </div>
            )}

            {/* Draggable Bottom-Right Landscape PiP (tap to swap Your Camera ↔ Recipient!) */}
            {isVideo && remoteEntries.length === 1 && localMediaStream && (
              <div
                onPointerDown={handlePipDragStart}
                style={{ right: `${pipOffset.right}px`, bottom: `${pipOffset.bottom}px` }}
                title="Drag to move • Click to swap camera view"
                className={cn(
                  "group absolute z-30 cursor-pointer overflow-hidden rounded-[10px] border border-white/20 bg-[#18181d] shadow-[0_6px_20px_rgba(0,0,0,0.55)] active:cursor-grabbing",
                  isPopup ? "h-[78px] w-[124px] sm:h-[88px] sm:w-[140px]" : "h-[124px] w-[198px] md:h-[144px] md:w-[230px]"
                )}
              >
                {isSwapped ? (
                  <RemoteVideoTile
                    stream={remoteEntries[0][1]}
                    user={
                      activeCall.participants?.find((p) => p._id === remoteEntries[0][0]) ||
                      primaryPeer
                    }
                    mediaState={remoteMediaStates[remoteEntries[0][0]]}
                    compact
                    showName={false}
                  />
                ) : (
                  <>
                    <video
                      ref={attachLocalVideo}
                      autoPlay
                      muted
                      playsInline
                      className={cn(
                        "h-full w-full object-cover",
                        shouldMirrorLocal && "scale-x-[-1]",
                        !videoEnabled && !screenSharing && "hidden"
                      )}
                    />
                    {!videoEnabled && !screenSharing && (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 bg-[#1b1b21] text-white/60">
                        <IoVideocamOff className="size-4" />
                      </div>
                    )}
                  </>
                )}

                {/* Tiny muted mic indicator in top-left of PiP (matches screenshot) */}
                {(!isSwapped ? !audioEnabled : primaryPeerState?.audioEnabled === false) && (
                  <span className="pointer-events-none absolute left-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
                    <IoMicOff className="size-3" />
                  </span>
                )}

                {/* Subtle swap badge on hover */}
                <span className="pointer-events-none absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-black/55 text-white/90 opacity-0 backdrop-blur-sm transition group-hover:opacity-100">
                  <IoSwapHorizontal className="size-3" />
                </span>
              </div>
            )}

            {/* Group calls (2+ remote peers): keep local PiP preview draggable */}
            {isVideo && remoteEntries.length > 1 && localMediaStream && (
              <div
                onPointerDown={handlePipDragStart}
                style={{ right: `${pipOffset.right}px`, bottom: `${pipOffset.bottom}px` }}
                className={cn(
                  "absolute z-30 cursor-grab overflow-hidden rounded-[10px] border border-white/20 bg-[#18181d] shadow-xl active:cursor-grabbing",
                  isPopup ? "h-[68px] w-[108px]" : "h-[116px] w-[184px]"
                )}
              >
                <video
                  ref={attachLocalVideo}
                  autoPlay
                  muted
                  playsInline
                  className={cn(
                    "h-full w-full object-cover",
                    shouldMirrorLocal && "scale-x-[-1]",
                    !videoEnabled && !screenSharing && "hidden"
                  )}
                />
                {!videoEnabled && !screenSharing && (
                  <div className="flex h-full w-full items-center justify-center bg-[#1b1b21] text-white/60">
                    <IoVideocamOff className="size-4" />
                  </div>
                )}
              </div>
            )}

            {/* Optional Full Call Settings Panel */}
            {settingsOpen && (
              <div className="absolute inset-x-3 bottom-3 z-40 mx-auto max-w-xs rounded-2xl border border-white/10 bg-[#1b1b21]/98 p-3.5 shadow-2xl backdrop-blur-md">
                <div className="mb-2.5 flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-white/80">
                    Call settings
                  </h4>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(false)}
                    className="text-xs text-[#60b4ff] cursor-pointer"
                  >
                    Done
                  </button>
                </div>
                <div className="space-y-2.5 text-xs">
                  <div>
                    <label className="mb-1 block text-white/60">Microphone</label>
                    <select
                      value={selectedAudioInput}
                      onChange={(e) => handlers.switchAudioInput?.(e.target.value)}
                      className="w-full rounded-lg bg-[#27272f] px-2.5 py-1.5 text-white outline-none"
                    >
                      {devices.audioIn.map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label || "Microphone"}
                        </option>
                      ))}
                    </select>
                  </div>
                  {isVideo && (
                    <div>
                      <label className="mb-1 block text-white/60">Camera</label>
                      <select
                        value={selectedVideoInput}
                        onChange={(e) => handlers.switchVideoInput?.(e.target.value)}
                        className="w-full rounded-lg bg-[#27272f] px-2.5 py-1.5 text-white outline-none"
                      >
                        {devices.videoIn.map((d) => (
                          <option key={d.deviceId} value={d.deviceId}>
                            {d.label || "Camera"}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {devices.audioOut.length > 0 && (
                    <div>
                      <label className="mb-1 block text-white/60">Speaker</label>
                      <select
                        value={selectedAudioOutput}
                        onChange={(e) => handlers.setAudioOutput?.(e.target.value)}
                        className="w-full rounded-lg bg-[#27272f] px-2.5 py-1.5 text-white outline-none"
                      >
                        {devices.audioOut.map((d) => (
                          <option key={d.deviceId} value={d.deviceId}>
                            {d.label || "Speaker"}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-white/80">Noise suppression</span>
                    <button
                      type="button"
                      onClick={() => handlers.toggleNoiseSuppression?.()}
                      className={cn(
                        "rounded-full px-3 py-1 font-medium cursor-pointer",
                        noiseSuppression ? "orvix-gradient text-white" : "bg-white/15 text-white/70"
                      )}
                    >
                      {noiseSuppression ? "On" : "Off"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Controls Bar — Split Pills Left, Share / ⋮ / Red Pill Hang-Up Right */}
          <div
            className={cn(
              "z-20 flex shrink-0 items-center justify-between gap-2 px-3",
              isMaximized
                ? "mx-auto mb-6 mt-2 rounded-full border border-white/10 bg-[#18181d]/95 px-4 py-2.5 shadow-2xl backdrop-blur-md gap-5"
                : "py-3"
            )}
          >
            {/* Left Group: Camera & Mic Split Pills */}
            <div className="flex items-center gap-2">
              {/* Camera split-pill */}
              <div
                className={cn(
                  "flex h-9 items-center overflow-hidden rounded-full transition",
                  videoEnabled
                    ? "bg-transparent hover:bg-white/10 text-white"
                    : "bg-white text-[#111114]"
                )}
              >
                <button
                  type="button"
                  onClick={() => handlers.toggleVideo?.()}
                  title={videoEnabled ? "Turn camera off" : "Turn camera on"}
                  className="flex h-full items-center pl-2.5 pr-1 cursor-pointer"
                >
                  {videoEnabled ? (
                    <IoVideocam className="size-[19px]" />
                  ) : (
                    <IoVideocamOff className="size-[19px]" />
                  )}
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      title="Camera options"
                      className="flex h-full items-center pl-0.5 pr-2 opacity-80 hover:opacity-100 cursor-pointer"
                    >
                      <IoChevronDown className="size-3.5" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="z-[95]">
                    {isVideo && (
                      <DropdownMenuItem onClick={() => handlers.switchCamera?.()}>
                        <IoCameraReverseOutline className="size-4" /> Flip camera
                      </DropdownMenuItem>
                    )}
                    {devices.videoIn.length > 0 && <DropdownMenuSeparator />}
                    {devices.videoIn.map((d) => (
                      <DropdownMenuItem
                        key={d.deviceId}
                        onClick={() => handlers.switchVideoInput?.(d.deviceId)}
                      >
                        {d.label || "Camera"}
                        {selectedVideoInput === d.deviceId ? " ✓" : ""}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Mic split-pill (turns white when muted — matches screenshot!) */}
              <div
                className={cn(
                  "flex h-9 items-center overflow-hidden rounded-full transition",
                  audioEnabled
                    ? "bg-transparent hover:bg-white/10 text-white"
                    : "bg-white text-[#111114]"
                )}
              >
                <button
                  type="button"
                  onClick={() => handlers.toggleAudio?.()}
                  title={audioEnabled ? "Mute microphone" : "Unmute microphone"}
                  className="flex h-full items-center pl-2.5 pr-1 cursor-pointer"
                >
                  {audioEnabled ? (
                    <IoMic className="size-[19px]" />
                  ) : (
                    <IoMicOff className="size-[19px]" />
                  )}
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      title="Microphone options"
                      className="flex h-full items-center pl-0.5 pr-2 opacity-80 hover:opacity-100 cursor-pointer"
                    >
                      <IoChevronDown className="size-3.5" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="z-[95]">
                    <DropdownMenuItem onClick={() => handlers.toggleNoiseSuppression?.()}>
                      Noise suppression: {noiseSuppression ? "On" : "Off"}
                    </DropdownMenuItem>
                    {devices.audioIn.length > 0 && <DropdownMenuSeparator />}
                    {devices.audioIn.map((d) => (
                      <DropdownMenuItem
                        key={d.deviceId}
                        onClick={() => handlers.switchAudioInput?.(d.deviceId)}
                      >
                        {d.label || "Microphone"}
                        {selectedAudioInput === d.deviceId ? " ✓" : ""}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            {/* Right Group: Screen Share, Overflow ⋮, Wide Red Pill Hang-Up */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handlers.toggleScreenShare?.()}
                title={screenSharing ? "Stop screen share" : "Share screen"}
                className={cn(
                  "hidden sm:flex size-9 items-center justify-center rounded-full transition cursor-pointer",
                  screenSharing
                    ? "orvix-gradient text-white"
                    : "text-white/85 hover:bg-white/10 hover:text-white"
                )}
              >
                <IoDesktopOutline className="size-[18px]" />
              </button>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    title="More call options"
                    className="flex size-9 items-center justify-center rounded-full text-white/85 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <IoEllipsisVertical className="size-[18px]" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="z-[95]">
                  <DropdownMenuItem onClick={() => setAddModalOpen(true)}>
                    <IoPersonAddOutline className="size-4" /> Add participant
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setSpeakerMuted((v) => !v)}>
                    {speakerMuted ? (
                      <>
                        <IoVolumeMute className="size-4" /> Unmute speaker
                      </>
                    ) : (
                      <>
                        <IoVolumeHigh className="size-4" /> Mute speaker
                      </>
                    )}
                  </DropdownMenuItem>
                  {isVideo && (
                    <DropdownMenuItem onClick={() => handlers.switchCamera?.()}>
                      <IoCameraReverseOutline className="size-4" /> Flip camera
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => setSettingsOpen((v) => !v)}>
                    <IoSettingsOutline className="size-4" /> Call settings
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => setCallViewMode("minimized")}>
                    <IoRemove className="size-4" /> Minimize to bar
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setCallViewMode(isMaximized ? "popup" : "maximized")}
                  >
                    {isMaximized ? (
                      <>
                        <IoContractOutline className="size-4" /> Restore popup
                      </>
                    ) : (
                      <>
                        <IoExpandOutline className="size-4" /> Full screen
                      </>
                    )}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <button
                type="button"
                onClick={() => handlers.endCall?.()}
                title="End call"
                className="ml-0.5 flex h-9 w-[54px] items-center justify-center rounded-full bg-[#ea0038] text-white shadow-md transition hover:brightness-110 active:scale-95 cursor-pointer"
              >
                <IoCall className="size-[19px] rotate-[135deg]" />
              </button>
            </div>
          </div>
        </div>
      )}

      <AddParticipantModal open={addModalOpen} onOpenChange={setAddModalOpen} />
    </>
  );
}
