import React, { useRef, useState, useEffect } from "react";
import { IoPlay, IoPause, IoMic } from "react-icons/io5";
import { formatDuration } from "@/lib/formatters";
import { cn } from "@/lib/utils";

const DEFAULT_BARS = [
  0.3, 0.5, 0.7, 0.4, 0.85, 0.6, 0.35, 0.75, 0.9, 0.55, 0.4, 0.65,
  0.8, 0.5, 0.3, 0.7, 0.95, 0.6, 0.45, 0.35, 0.6, 0.8, 0.5, 0.4,
  0.7, 0.55, 0.35, 0.65, 0.45, 0.3,
];

export function VoiceNotePlayer({ src, duration = 0, waveform = [], isMine = false }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(duration || 0);
  const [playbackRate, setPlaybackRate] = useState(1);

  const bars = waveform && waveform.length >= 10 ? waveform.slice(0, 32) : DEFAULT_BARS;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTime = () => setCurrentTime(audio.currentTime);
    const onMeta = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setTotalDuration(audio.duration);
      }
    };
    const onEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };

    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onMeta);
    audio.addEventListener("ended", onEnded);

    return () => {
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onMeta);
      audio.removeEventListener("ended", onEnded);
    };
  }, [src]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      audio.playbackRate = playbackRate;
      audio.play().catch(() => {});
      setPlaying(true);
    }
  };

  const cycleRate = () => {
    const next = playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1;
    setPlaybackRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const handleSeek = (idx) => {
    const audio = audioRef.current;
    if (!audio || !totalDuration) return;
    const ratio = idx / bars.length;
    audio.currentTime = ratio * totalDuration;
    setCurrentTime(audio.currentTime);
  };

  const progress = totalDuration > 0 ? currentTime / totalDuration : 0;

  return (
    <div className="flex min-w-[230px] max-w-[290px] items-center gap-2.5 py-1">
      <audio ref={audioRef} src={src} preload="metadata" />

      <button
        type="button"
        onClick={togglePlay}
        className="flex size-9 shrink-0 items-center justify-center rounded-full text-wa-icon dark:text-[#d1d7db] transition hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
      >
        {playing ? <IoPause className="size-6" /> : <IoPlay className="size-6 translate-x-0.5" />}
      </button>

      <div className="flex flex-1 flex-col gap-1">
        <div className="flex h-7 items-center gap-[2px]">
          {bars.map((amp, i) => {
            const active = i / bars.length <= progress;
            return (
              <button
                key={i}
                type="button"
                onClick={() => handleSeek(i)}
                className={cn(
                  "w-[3px] flex-1 rounded-full transition-colors cursor-pointer",
                  active
                    ? isMine
                      ? "bg-[#53bdeb]"
                      : "bg-wa-teal"
                    : isMine
                    ? "bg-wa-text-secondary/35 dark:bg-white/25"
                    : "bg-wa-text-secondary/35 dark:bg-white/20"
                )}
                style={{ height: `${Math.max(18, Math.min(100, amp * 100))}%` }}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between text-[11px] text-wa-bubble-meta">
          <span>{formatDuration(playing || currentTime > 0 ? currentTime : totalDuration)}</span>
          <div className="flex items-center gap-1.5">
            {playing && (
              <button
                type="button"
                onClick={cycleRate}
                className="rounded-full bg-black/15 px-1.5 py-0.2 text-[10px] font-semibold text-wa-text cursor-pointer"
              >
                {playbackRate}x
              </button>
            )}
            <IoMic className="size-3.5 text-wa-teal" />
          </div>
        </div>
      </div>
    </div>
  );
}
