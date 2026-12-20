import React, { useEffect, useRef, useState } from "react";
import { useCallStore } from "@/store/useCallStore";
import { UserAvatar } from "@/components/common/UserAvatar";
import { AddParticipantModal } from "./AddParticipantModal";
import { formatDuration } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import {
  IoMic,
  IoMicOff,
  IoVideocam,
  IoVideocamOff,
  IoVolumeHigh,
  IoCameraReverseOutline,
  IoDesktopOutline,
  IoSettingsOutline,
  IoPersonAddOutline,
  IoCall,
  IoContractOutline,
  IoExpandOutline,
} from "react-icons/io5";

function RemoteVideoTile({ stream, user, audioOutputId, mediaState }) {
  const videoRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !stream) return;
    el.srcObject = stream;
    if (audioOutputId && typeof el.setSinkId === "function") {
      el.setSinkId(audioOutputId).catch(() => {});
    }
  }, [stream, audioOutputId]);

  const hasVideo = stream?.getVideoTracks()?.length > 0 && mediaState?.videoEnabled !== false;

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-xl bg-[#111b21]">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        className={cn("h-full w-full object-cover", !hasVideo && "hidden")}
      />
      {!hasVideo && (
        <div className="flex flex-col items-center gap-3">
          <UserAvatar src={user?.avatar} name={user?.name || "User"} size="2xl" />
          <span className="text-base font-medium text-white">{user?.name || "Participant"}</span>
        </div>
      )}
      <div className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full bg-black/50 px-3 py-1 text-xs text-white backdrop-blur-sm">
        <span>{user?.name || "Participant"}</span>
        {mediaState?.audioEnabled === false && <IoMicOff className="size-3.5 text-rose-400" />}
      </div>
    </div>
  );
}

export function ActiveCallOverlay() {
  const activeCall = useCallStore((s) => s.activeCall);
  const minimized = useCallStore((s) => s.minimized);
  const setMinimized = useCallStore((s) => s.setMinimized);
  const localStream = useCallStore((s) => s.localStream);
  const screenStream = useCallStore((s) => s.screenStream);
  const remoteStreams = useCallStore((s) => s.remoteStreams);
  const remoteMediaStates = useCallStore((s) => s.remoteMediaStates);

  const audioEnabled = useCallStore((s) => s.audioEnabled);
  const videoEnabled = useCallStore((s) => s.videoEnabled);
  const screenSharing = useCallStore((s) => s.screenSharing);
  const noiseSuppression = useCallStore((s) => s.noiseSuppression);
  const networkQuality = useCallStore((s) => s.networkQuality);
  const selectedAudioInput = useCallStore((s) => s.selectedAudioInput);
  const selectedVideoInput = useCallStore((s) => s.selectedVideoInput);
  const selectedAudioOutput = useCallStore((s) => s.selectedAudioOutput);

  const handlers = useCallStore((s) => s.handlers);

  const localVideoRef = useRef(null);
  const [elapsed, setElapsed] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [devices, setDevices] = useState({ audioIn: [], videoIn: [], audioOut: [] });
  const [speakerMode, setSpeakerMode] = useState(true);

  // Draggable PiP coordinates
  const [pipPos, setPipPos] = useState({ x: 16, y: 16 });
  const dragRef = useRef(null);

  useEffect(() => {
    const el = localVideoRef.current;
    if (!el) return;
    el.srcObject = screenSharing && screenStream ? screenStream : localStream;
  }, [localStream, screenStream, screenSharing, minimized]);

  // Call duration timer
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

  // Enumerate media devices when opening in-call settings
  useEffect(() => {
    if (!settingsOpen || !navigator.mediaDevices?.enumerateDevices) return;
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
  }, [settingsOpen]);

  if (!activeCall) return null;

  const isVideo = activeCall.callType === "video";
  const remoteEntries = Object.entries(remoteStreams);
  const primaryPeer = activeCall.remoteUser || activeCall.participants?.[0];

  const statusText =
    activeCall.status === "connected"
      ? formatDuration(elapsed)
      : activeCall.status === "ringing"
      ? "Ringing..."
      : "Calling...";

  // Draggable PiP pointer handlers
  const handlePipPointerDown = (e) => {
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initX: pipPos.x,
      initY: pipPos.y,
    };
  };
  const handlePipPointerMove = (e) => {
    if (!dragRef.current) return;
    const dx = dragRef.current.startX - e.clientX;
    const dy = e.clientY - dragRef.current.startY;
    setPipPos({
      x: Math.max(8, dragRef.current.initX + dx),
      y: Math.max(8, dragRef.current.initY + dy),
    });
  };
  const handlePipPointerUp = () => {
    dragRef.current = null;
  };

  // Minimized Floating PiP Window
  if (minimized) {
    return (
      <div className="fixed bottom-20 right-4 z-[85] flex w-60 items-center gap-3 rounded-2xl border border-white/10 bg-[#202c33] p-3 text-white shadow-2xl md:bottom-6">
        <UserAvatar src={primaryPeer?.avatar} name={primaryPeer?.name || "Call"} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{primaryPeer?.name || "Call"}</p>
          <p className="text-xs text-[#38bdf8]">{statusText}</p>
        </div>
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="rounded-full p-1.5 text-white/80 hover:bg-white/10 cursor-pointer"
          title="Expand call"
        >
          <IoExpandOutline className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => handlers.endCall?.()}
          className="flex size-8 items-center justify-center rounded-full bg-[#ea0038] text-white cursor-pointer"
          title="End call"
        >
          <IoCall className="size-4 rotate-[135deg]" />
        </button>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[85] flex flex-col bg-[#0b141a] text-white select-none"
      onPointerMove={handlePipPointerMove}
      onPointerUp={handlePipPointerUp}
    >
      {/* Top bar */}
      <div className="z-20 flex h-16 items-center justify-between px-4 bg-gradient-to-b from-black/60 to-transparent">
        <button
          type="button"
          onClick={() => setMinimized(true)}
          className="rounded-full p-2 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer"
          title="Minimize call"
        >
          <IoContractOutline className="size-5" />
        </button>

        <div className="text-center">
          <p className="text-base font-medium">
            {activeCall.isGroupCall ? `Group ${isVideo ? "Video" : "Voice"} Call` : primaryPeer?.name}
          </p>
          <div className="mt-0.5 flex items-center justify-center gap-2 text-xs text-white/75 tabular-nums">
            <span>{statusText}</span>
            {activeCall.status === "connected" && (
              <span
                title={`Network quality: ${networkQuality}`}
                className="inline-flex items-end gap-[2px] h-3"
              >
                <span
                  className={cn(
                    "w-[3px] h-1.5 rounded-full",
                    networkQuality === "poor"
                      ? "bg-amber-400"
                      : networkQuality === "fair"
                      ? "bg-yellow-300"
                      : "bg-[#0088F8]"
                  )}
                />
                <span
                  className={cn(
                    "w-[3px] h-2 rounded-full",
                    networkQuality === "poor"
                      ? "bg-white/25"
                      : networkQuality === "fair"
                      ? "bg-yellow-300"
                      : "bg-[#0088F8]"
                  )}
                />
                <span
                  className={cn(
                    "w-[3px] h-3 rounded-full",
                    networkQuality === "good" ? "bg-[#0088F8]" : "bg-white/25"
                  )}
                />
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setAddModalOpen(true)}
          className="rounded-full p-2 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer"
          title="Add participant"
        >
          <IoPersonAddOutline className="size-5" />
        </button>
      </div>

      {/* Main Video / Avatar Stage */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-3">
        {isVideo && remoteEntries.length > 0 ? (
          <div
            className={cn(
              "grid h-full w-full gap-2",
              remoteEntries.length === 1 && "grid-cols-1",
              remoteEntries.length === 2 && "grid-cols-1 md:grid-cols-2",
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
                  audioOutputId={selectedAudioOutput}
                  mediaState={remoteMediaStates[peerId]}
                />
              );
            })}
          </div>
        ) : (
          /* Voice call or waiting for peer */
          <div className="flex flex-col items-center justify-center gap-6">
            {/* Hidden audio elements so voice-only calls play sound */}
            {remoteEntries.map(([peerId, stream]) => (
              <audio
                key={peerId}
                autoPlay
                ref={(el) => {
                  if (!el) return;
                  if (el.srcObject !== stream) el.srcObject = stream;
                  if (selectedAudioOutput && typeof el.setSinkId === "function") {
                    el.setSinkId(selectedAudioOutput).catch(() => {});
                  }
                }}
              />
            ))}

            <div className="relative">
              {activeCall.status !== "connected" && (
                <span className="absolute -inset-4 rounded-full bg-[#7818F8]/35 wa-ring-pulse" />
              )}
              <UserAvatar
                src={primaryPeer?.avatar}
                name={primaryPeer?.name || "User"}
                size="2xl"
                className="ring-4 ring-white/10"
              />
            </div>

            <div className="text-center">
              <h2 className="text-2xl font-medium">{primaryPeer?.name}</h2>
              <p className="mt-1 text-sm text-white/70">{statusText}</p>
            </div>
          </div>
        )}

        {/* Draggable Local Video PiP Preview */}
        {isVideo && localStream && (
          <div
            onPointerDown={handlePipPointerDown}
            style={{ right: `${pipPos.x}px`, top: `${pipPos.y}px` }}
            className="absolute z-30 h-40 w-28 md:h-48 md:w-36 cursor-grab overflow-hidden rounded-xl border border-white/20 bg-black shadow-2xl active:cursor-grabbing"
          >
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className={cn(
                "h-full w-full object-cover",
                !screenSharing && "scale-x-[-1]",
                !videoEnabled && !screenSharing && "opacity-0"
              )}
            />
            {!videoEnabled && !screenSharing && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#202c33]">
                <IoVideocamOff className="size-6 text-white/60" />
              </div>
            )}
          </div>
        )}

        {/* In-Call Device Settings Popover */}
        {settingsOpen && (
          <div className="absolute bottom-4 left-1/2 z-40 w-[90%] max-w-sm -translate-x-1/2 rounded-2xl border border-white/10 bg-[#202c33] p-4 shadow-2xl">
            <h4 className="mb-3 text-sm font-medium text-white">Call settings</h4>
            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-white/60">Microphone</label>
                <select
                  value={selectedAudioInput}
                  onChange={(e) => handlers.switchAudioInput?.(e.target.value)}
                  className="w-full rounded-lg bg-[#2a3942] px-2.5 py-2 text-white outline-none"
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
                    className="w-full rounded-lg bg-[#2a3942] px-2.5 py-2 text-white outline-none"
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
                  <label className="mb-1 block text-white/60">Speaker output</label>
                  <select
                    value={selectedAudioOutput}
                    onChange={(e) => handlers.setAudioOutput?.(e.target.value)}
                    className="w-full rounded-lg bg-[#2a3942] px-2.5 py-2 text-white outline-none"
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

      {/* Bottom In-Call Controls Dock */}
      <div className="z-20 mx-auto mb-6 mt-2 flex flex-wrap items-center justify-center gap-3 rounded-full bg-[#202c33]/95 px-5 py-3 shadow-2xl backdrop-blur-md">
        <button
          type="button"
          onClick={() => handlers.toggleAudio?.()}
          title={audioEnabled ? "Mute microphone" : "Unmute microphone"}
          className={cn(
            "flex size-12 items-center justify-center rounded-full transition cursor-pointer",
            audioEnabled ? "bg-white/15 hover:bg-white/25" : "bg-white text-[#111b21]"
          )}
        >
          {audioEnabled ? <IoMic className="size-5" /> : <IoMicOff className="size-5" />}
        </button>

        <button
          type="button"
          onClick={() => setSpeakerMode((v) => !v)}
          title="Speaker output"
          className={cn(
            "flex size-12 items-center justify-center rounded-full transition cursor-pointer",
            speakerMode ? "bg-white/15 hover:bg-white/25" : "bg-white/5 text-white/50"
          )}
        >
          <IoVolumeHigh className="size-5" />
        </button>

        <button
          type="button"
          onClick={() => handlers.toggleVideo?.()}
          title={videoEnabled ? "Turn camera off" : "Turn camera on"}
          className={cn(
            "flex size-12 items-center justify-center rounded-full transition cursor-pointer",
            videoEnabled ? "bg-white/15 hover:bg-white/25" : "bg-white text-[#111b21]"
          )}
        >
          {videoEnabled ? <IoVideocam className="size-5" /> : <IoVideocamOff className="size-5" />}
        </button>

        {isVideo && (
          <button
            type="button"
            onClick={() => handlers.switchCamera?.()}
            title="Switch / Flip camera"
            className="flex size-12 items-center justify-center rounded-full bg-white/15 transition hover:bg-white/25 cursor-pointer"
          >
            <IoCameraReverseOutline className="size-5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => handlers.toggleScreenShare?.()}
          title={screenSharing ? "Stop screen share" : "Share screen"}
          className={cn(
            "hidden md:flex size-12 items-center justify-center rounded-full transition cursor-pointer",
            screenSharing ? "orvix-gradient text-white" : "bg-white/15 hover:bg-white/25"
          )}
        >
          <IoDesktopOutline className="size-5" />
        </button>

        <button
          type="button"
          onClick={() => setSettingsOpen((v) => !v)}
          title="Call settings"
          className={cn(
            "flex size-12 items-center justify-center rounded-full transition cursor-pointer",
            settingsOpen ? "orvix-gradient text-white" : "bg-white/15 hover:bg-white/25"
          )}
        >
          <IoSettingsOutline className="size-5" />
        </button>

        <button
          type="button"
          onClick={() => handlers.endCall?.()}
          title="End call"
          className="flex size-12 items-center justify-center rounded-full bg-[#ea0038] text-white shadow-lg transition hover:opacity-90 cursor-pointer"
        >
          <IoCall className="size-5 rotate-[135deg]" />
        </button>
      </div>

      <AddParticipantModal open={addModalOpen} onOpenChange={setAddModalOpen} />
    </div>
  );
}
