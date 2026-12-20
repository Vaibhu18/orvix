import { useRef, useCallback, useEffect } from "react";

/**
 * Generates subtle Orvix-style ringtone (incoming) and ringback (outgoing)
 * audio patterns using the Web Audio API — no external audio assets required.
 */
export function useRingtone() {
  const ctxRef = useRef(null);
  const timerRef = useRef(null);

  const stop = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (ctxRef.current) {
      ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
  }, []);

  const playTone = (ctx, freq, startOffset, duration, gainVal = 0.08) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
    gain.gain.exponentialRampToValueAtTime(gainVal, ctx.currentTime + startOffset + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + startOffset);
    osc.stop(ctx.currentTime + startOffset + duration + 0.02);
  };

  const playIncoming = useCallback(() => {
    stop();
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      ctxRef.current = ctx;

      const burst = () => {
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        // Pleasant marimba-like double-ring pattern
        playTone(ctx, 523.25, 0.0, 0.22, 0.09);
        playTone(ctx, 659.25, 0.14, 0.22, 0.09);
        playTone(ctx, 783.99, 0.28, 0.28, 0.08);
        playTone(ctx, 659.25, 0.72, 0.2, 0.07);
        playTone(ctx, 783.99, 0.86, 0.3, 0.08);
      };

      burst();
      timerRef.current = setInterval(burst, 2600);
    } catch {
      // Autoplay policies may block audio prior to user interaction
    }
  }, [stop]);

  const playRingback = useCallback(() => {
    stop();
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      ctxRef.current = ctx;

      const burst = () => {
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        playTone(ctx, 425, 0.0, 1.0, 0.05);
      };

      burst();
      timerRef.current = setInterval(burst, 3200);
    } catch {
      // ignore autoplay errors
    }
  }, [stop]);

  useEffect(() => stop, [stop]);

  return { playIncoming, playRingback, stop };
}
