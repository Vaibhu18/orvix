import { useState, useRef, useCallback, useEffect } from "react";

export function useVoiceRecorder() {
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [duration, setDuration] = useState(0);
  const [waveform, setWaveform] = useState([]);
  const [error, setError] = useState(null);

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const analyserRef = useRef(null);
  const audioCtxRef = useRef(null);
  const animRef = useRef(null);
  const durationRef = useRef(0);
  const waveformSamplesRef = useRef([]);

  const cleanup = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (animRef.current) cancelAnimationFrame(animRef.current);
    timerRef.current = null;
    animRef.current = null;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    mediaRecorderRef.current = null;
    setIsRecording(false);
    setIsPaused(false);
  }, []);

  const startRecording = useCallback(async () => {
    setError(null);
    chunksRef.current = [];
    waveformSamplesRef.current = [];
    durationRef.current = 0;
    setDuration(0);
    setWaveform([]);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(100);
      setIsRecording(true);
      setIsPaused(false);

      // AudioContext for real-time waveform bars
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;

      const dataArray = new Uint8Array(analyser.fftSize);
      let tick = 0;
      const sampleLoop = () => {
        if (!analyserRef.current) return;
        if (mediaRecorderRef.current?.state === "recording") {
          analyserRef.current.getByteTimeDomainData(dataArray);
          let sumSq = 0;
          let maxDev = 0;
          for (let i = 0; i < dataArray.length; i++) {
            const dev = Math.abs(dataArray[i] - 128);
            sumSq += dev * dev;
            if (dev > maxDev) maxDev = dev;
          }
          const rms = Math.sqrt(sumSq / dataArray.length);
          const normalized = Math.max(rms / 24, maxDev / 64);
          const level = Math.min(1, Math.max(0.14, normalized));
          if (++tick % 6 === 0) {
            waveformSamplesRef.current.push(Number(level.toFixed(2)));
            setWaveform((prev) => [...prev.slice(-39), Number(level.toFixed(2))]);
          }
        }
        animRef.current = requestAnimationFrame(sampleLoop);
      };
      animRef.current = requestAnimationFrame(sampleLoop);

      timerRef.current = setInterval(() => {
        durationRef.current += 1;
        setDuration(durationRef.current);
      }, 1000);
    } catch (err) {
      setError("Microphone access denied. Please allow microphone permissions.");
      cleanup();
    }
  }, [cleanup]);

  const togglePause = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (rec.state === "recording") {
      rec.pause();
      if (timerRef.current) clearInterval(timerRef.current);
      setIsPaused(true);
    } else if (rec.state === "paused") {
      rec.resume();
      timerRef.current = setInterval(() => {
        durationRef.current += 1;
        setDuration(durationRef.current);
      }, 1000);
      setIsPaused(false);
    }
  }, []);

  const cancelRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
    }
    chunksRef.current = [];
    cleanup();
    setDuration(0);
    setWaveform([]);
  }, [cleanup]);

  const stopAndGetFile = useCallback(() => {
    return new Promise((resolve) => {
      const rec = mediaRecorderRef.current;
      if (!rec || rec.state === "inactive") {
        cleanup();
        resolve(null);
        return;
      }

      const finalDuration = Math.max(1, durationRef.current);
      // Downsample waveform to 36 bars for compact DB storage
      const raw = waveformSamplesRef.current;
      const normalizedWaveform = [];
      const bars = 36;
      if (raw.length === 0) {
        for (let i = 0; i < bars; i++) normalizedWaveform.push(0.2);
      } else {
        for (let i = 0; i < bars; i++) {
          const idx = Math.floor((i / bars) * raw.length);
          normalizedWaveform.push(raw[idx] ?? 0.15);
        }
      }

      rec.onstop = () => {
        const mimeType = rec.mimeType || "audio/webm";
        const ext = mimeType.includes("mp4") ? "m4a" : "webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const file = new File([blob], `voice-note-${Date.now()}.${ext}`, { type: mimeType });
        cleanup();
        setDuration(0);
        setWaveform([]);
        resolve({ file, duration: finalDuration, waveform: normalizedWaveform });
      };
      rec.stop();
    });
  }, [cleanup]);

  useEffect(() => cleanup, [cleanup]);

  return {
    isRecording,
    isPaused,
    duration,
    waveform,
    error,
    startRecording,
    togglePause,
    cancelRecording,
    stopAndGetFile,
  };
}
