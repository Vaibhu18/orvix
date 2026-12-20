import React, { useState, useRef, useEffect } from "react";
import EmojiPicker, { EmojiStyle, SuggestionMode } from "emoji-picker-react";
import { useUIStore } from "@/store/useUIStore";
import { useChatStore } from "@/store/useChatStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { useIsMobile } from "@/hooks/useIsMobile";
import { getSocket } from "@/services/socket";
import { api } from "@/services/api";
import { toast } from "@/store/useToastStore";
import { formatDuration } from "@/lib/formatters";
import { AttachmentPreviewModal } from "./AttachmentPreviewModal";
import {
  IoSend,
  IoMic,
  IoAttach,
  IoClose,
  IoTrashOutline,
  IoPause,
  IoPlay,
  IoImageOutline,
  IoDocumentTextOutline,
  IoCameraOutline,
} from "react-icons/io5";
import { BsEmojiSmile } from "react-icons/bs";

export function MessageInput({ conversation }) {
  const user = useAuthStore((s) => s.user);
  const theme = useUIStore((s) => s.theme);
  const replyingTo = useChatStore((s) => s.replyingTo);
  const editingMessage = useChatStore((s) => s.editingMessage);
  const clearComposerState = useChatStore((s) => s.clearComposerState);
  const sendMessage = useChatStore((s) => s.sendMessage);

  const [text, setText] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState(null);
  const [sending, setSending] = useState(false);

  const inputRef = useRef(null);
  const emojiContainerRef = useRef(null);
  const emojiBtnRef = useRef(null);
  const attachContainerRef = useRef(null);
  const attachBtnRef = useRef(null);
  const mediaInputRef = useRef(null);
  const docInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const isTypingRef = useRef(false);

  const recorder = useVoiceRecorder();
  const isMobile = useIsMobile();

  const focusInput = () => {
    const doFocus = () => {
      const el = inputRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      const len = el.value.length;
      try {
        el.setSelectionRange(len, len);
      } catch {
        // ignore
      }
    };
    doFocus();
    requestAnimationFrame(doFocus);
    setTimeout(doFocus, 60);
  };

  useEffect(() => {
    if (editingMessage) {
      setText(editingMessage.text || "");
      focusInput();
    }
  }, [editingMessage]);

  useEffect(() => {
    if (replyingTo) {
      focusInput();
    }
  }, [replyingTo]);

  // Auto-expand textarea up to exactly 10 lines, then scroll internally
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    const styles = window.getComputedStyle(el);
    const lineHeight = parseFloat(styles.lineHeight) || 20;
    const paddingY =
      (parseFloat(styles.paddingTop) || 0) + (parseFloat(styles.paddingBottom) || 0);
    const maxHeight = lineHeight * 10 + paddingY;
    el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [text, isMobile, recorder.isRecording]);

  useEffect(() => {
    if (!emojiOpen && !attachOpen) return;

    const handleOutsideClick = (e) => {
      const target = e.target;
      if (
        emojiOpen &&
        !emojiContainerRef.current?.contains(target) &&
        !emojiBtnRef.current?.contains(target)
      ) {
        setEmojiOpen(false);
      }
      if (
        attachOpen &&
        !attachContainerRef.current?.contains(target) &&
        !attachBtnRef.current?.contains(target)
      ) {
        setAttachOpen(false);
      }
    };

    const handleEscape = (e) => {
      if (e.key === "Escape") {
        setEmojiOpen(false);
        setAttachOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [emojiOpen, attachOpen]);

  useEffect(() => {
    if (recorder.error) toast.error(recorder.error);
  }, [recorder.error]);

  const emitTyping = (typing) => {
    if (!conversation?._id) return;
    if (typing && !isTypingRef.current) {
      isTypingRef.current = true;
      getSocket()?.emit("typing:start", { conversationId: conversation._id });
    } else if (!typing && isTypingRef.current) {
      isTypingRef.current = false;
      getSocket()?.emit("typing:stop", { conversationId: conversation._id });
    }
  };

  const handleTextChange = (e) => {
    setText(e.target.value);
    emitTyping(true);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => emitTyping(false), 1800);
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || !conversation?._id) return;

    emitTyping(false);
    setEmojiOpen(false);

    if (editingMessage) {
      if (sending) return;
      setSending(true);
      try {
        const { data } = await api.patch(`/messages/${editingMessage._id}/edit`, {
          text: trimmed,
        });
        useChatStore.getState().updateMessage(data.message);
        setText("");
        clearComposerState();
        toast.success("Message edited");
      } catch (err) {
        toast.error(err.userMessage || "Failed to edit message");
      } finally {
        setSending(false);
        focusInput();
      }
      return;
    }

    // Instant optimistic send — clear input & show bubble immediately (0ms feel!)
    const replySnapshot = replyingTo || null;
    setText("");
    clearComposerState();
    focusInput();

    useChatStore
      .getState()
      .sendTextMessageOptimistic({
        conversationId: conversation._id,
        text: trimmed,
        replyTo: replySnapshot,
      })
      .catch((err) => {
        toast.error(err.userMessage || "Failed to send message");
      });
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    } else if (e.key === "Escape") {
      if (replyingTo || editingMessage) {
        clearComposerState();
        setText("");
      }
      setEmojiOpen(false);
      setAttachOpen(false);
    }
  };

  const handleFileSelected = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    setAttachOpen(false);
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      toast.error("File must be smaller than 50 MB.");
      return;
    }
    setPendingFile(file);
  };

  const handleSendAttachment = async ({ file, caption, isViewOnce }) => {
    if (!conversation?._id || sending) return;
    setSending(true);
    try {
      const formData = new FormData();
      formData.append("conversationId", conversation._id);
      formData.append("file", file);
      if (caption) formData.append("text", caption);
      if (isViewOnce) formData.append("isViewOnce", "true");
      if (replyingTo?._id) formData.append("replyTo", replyingTo._id);

      await sendMessage(formData);
      setPendingFile(null);
      clearComposerState();
    } catch (err) {
      toast.error(err.userMessage || "Failed to upload media. Check Cloudinary configuration.");
    } finally {
      setSending(false);
    }
  };

  const handleSendVoiceNote = async () => {
    const result = await recorder.stopAndGetFile();
    if (!result || !conversation?._id) return;
    setSending(true);
    try {
      const formData = new FormData();
      formData.append("conversationId", conversation._id);
      formData.append("file", result.file);
      formData.append("duration", String(result.duration));
      formData.append("waveform", JSON.stringify(result.waveform));
      if (replyingTo?._id) formData.append("replyTo", replyingTo._id);

      await sendMessage(formData);
      clearComposerState();
    } catch (err) {
      toast.error(err.userMessage || "Failed to send voice note");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="relative z-20 shrink-0 bg-transparent pb-safe">
      {/* Hidden file inputs */}
      <input
        ref={mediaInputRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        onChange={handleFileSelected}
      />
      <input
        ref={docInputRef}
        type="file"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar,.json"
        className="hidden"
        onChange={handleFileSelected}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*,video/*"
        capture="environment"
        className="hidden"
        onChange={handleFileSelected}
      />

      {/* Emoji Picker popover */}
      {emojiOpen && (
        <div
          ref={emojiContainerRef}
          className="absolute bottom-[68px] left-2 z-40 shadow-2xl rounded-xl overflow-hidden md:left-10"
        >
          <EmojiPicker
            theme={theme}
            emojiStyle={EmojiStyle.APPLE}
            suggestedEmojisMode={SuggestionMode.RECENT}
            searchPlaceHolder="Search emoji"
            previewConfig={{ showPreview: false }}
            skinTonesDisabled
            lazyLoadEmojis
            width={Math.min(400, window.innerWidth - 16)}
            height={400}
            onEmojiClick={(emojiData) => {
              setText((prev) => prev + emojiData.emoji);
              inputRef.current?.focus();
            }}
          />
        </div>
      )}

      {/* Attachment menu popover */}
      {attachOpen && (
        <div
          ref={attachContainerRef}
          className="absolute bottom-[68px] right-16 z-40 w-52 rounded-xl border border-wa-border bg-popover py-2 shadow-2xl md:left-3 md:right-auto"
        >
          <button
            type="button"
            onClick={() => mediaInputRef.current?.click()}
            className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-wa-text hover:bg-wa-hover cursor-pointer"
          >
            <IoImageOutline className="size-5 text-sky-500" />
            <span>Photos &amp; videos</span>
          </button>
          <button
            type="button"
            onClick={() => docInputRef.current?.click()}
            className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-wa-text hover:bg-wa-hover cursor-pointer"
          >
            <IoDocumentTextOutline className="size-5 text-violet-500" />
            <span>Document</span>
          </button>
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-wa-text hover:bg-wa-hover cursor-pointer"
          >
            <IoCameraOutline className="size-5 text-rose-500" />
            <span>Camera</span>
          </button>
        </div>
      )}

      {/* Reply / Edit Banner */}
      {(replyingTo || editingMessage) && (
        <div className="flex items-center gap-3 border-t border-wa-border bg-wa-panel px-4 py-2">
          <div className="min-w-0 flex-1 rounded-md border-l-4 border-l-wa-teal bg-wa-search px-3 py-1.5">
            <p className="text-xs font-semibold text-wa-teal">
              {editingMessage
                ? "Editing message"
                : (replyingTo.senderId?._id || replyingTo.senderId)?.toString() === user?._id?.toString()
                ? "You"
                : replyingTo.senderId?.name || "Replying"}
            </p>
            <p className="truncate text-xs text-wa-text-secondary">
              {editingMessage
                ? editingMessage.text
                : replyingTo.isViewOnce
                ? "View once media"
                : replyingTo.text || replyingTo.fileName || replyingTo.type}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              clearComposerState();
              if (editingMessage) setText("");
            }}
            className="rounded-full p-1.5 text-wa-icon hover:bg-wa-hover cursor-pointer"
          >
            <IoClose className="size-5" />
          </button>
        </div>
      )}

      {/* Active Voice Recorder Bar */}
      {recorder.isRecording ? (
        <div className="flex h-[62px] w-full items-center gap-1.5 px-2 sm:gap-2.5 sm:px-3 overflow-hidden">
          <button
            type="button"
            onClick={recorder.cancelRecording}
            title="Discard recording"
            className="flex size-9 sm:size-10 shrink-0 items-center justify-center rounded-full text-wa-danger hover:bg-wa-hover cursor-pointer"
          >
            <IoTrashOutline className="size-5" />
          </button>

          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3 overflow-hidden rounded-full bg-white shadow-sm dark:bg-[#1b1b21]/95 dark:backdrop-blur-md dark:border dark:border-white/[0.07] md:bg-wa-input-bg md:shadow-none px-3 py-2 sm:px-4">
            <span className="size-2.5 shrink-0 rounded-full bg-wa-danger animate-pulse" />
            <span className="shrink-0 text-sm font-medium tabular-nums text-wa-text">
              {formatDuration(recorder.duration)}
            </span>
            <div className="flex min-w-0 flex-1 items-center justify-end gap-[2px] h-6 overflow-hidden">
              {recorder.waveform.map((amp, i) => (
                <span
                  key={i}
                  className="w-[3px] shrink-0 rounded-full bg-wa-teal transition-all duration-75"
                  style={{ height: `${Math.max(18, amp * 100)}%` }}
                />
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={recorder.togglePause}
            title={recorder.isPaused ? "Resume" : "Pause"}
            className="flex size-9 sm:size-10 shrink-0 items-center justify-center rounded-full text-wa-icon hover:bg-wa-hover cursor-pointer"
          >
            {recorder.isPaused ? <IoPlay className="size-5" /> : <IoPause className="size-5" />}
          </button>

          <button
            type="button"
            onClick={handleSendVoiceNote}
            disabled={sending}
            title="Send voice note"
            className="flex size-11 md:size-10 shrink-0 items-center justify-center rounded-full orvix-gradient text-white shadow hover:brightness-110 disabled:opacity-60 cursor-pointer"
          >
            <IoSend className="size-4 translate-x-0.5" />
          </button>
        </div>
      ) : isMobile ? (
        /* Mobile Input Bar: floating rounded pill + circular green mic/send button */
        <form onSubmit={handleSubmit} className="flex items-end gap-2 px-2 pb-2 pt-1">
          <div className="flex min-w-0 flex-1 items-end gap-0.5 rounded-[24px] bg-white px-1.5 py-1 shadow-sm dark:bg-[#1b1b21]/95 dark:backdrop-blur-md dark:border dark:border-white/[0.07]">
            <button
              ref={emojiBtnRef}
              type="button"
              onClick={() => {
                setEmojiOpen((v) => !v);
                setAttachOpen(false);
              }}
              className="flex size-10 shrink-0 items-center justify-center rounded-full text-wa-icon transition active:bg-wa-hover"
              title="Emoji"
            >
              <BsEmojiSmile className="size-[22px]" />
            </button>

            <textarea
              ref={inputRef}
              rows={1}
              value={text}
              onChange={handleTextChange}
              onKeyDown={handleKeyDown}
              onFocus={() => {
                setEmojiOpen(false);
                setAttachOpen(false);
              }}
              placeholder="Message"
              className="min-w-0 flex-1 resize-none bg-transparent py-2 text-[16px] leading-[22px] text-wa-text caret-[#0088F8] placeholder:text-wa-text-secondary focus:outline-none wa-scrollbar"
            />

            <button
              ref={attachBtnRef}
              type="button"
              onClick={() => {
                setAttachOpen((v) => !v);
                setEmojiOpen(false);
              }}
              className="flex size-9 shrink-0 items-center justify-center rounded-full text-wa-icon transition active:bg-wa-hover"
              title="Attach"
            >
              <IoAttach className="size-[23px] -rotate-45" />
            </button>

            {!text.trim() && !editingMessage && (
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="flex size-9 shrink-0 items-center justify-center rounded-full text-wa-icon transition active:bg-wa-hover"
                title="Camera"
              >
                <IoCameraOutline className="size-[22px]" />
              </button>
            )}
          </div>

          {text.trim() || editingMessage ? (
            <button
              type="submit"
              disabled={sending}
              title="Send"
              className="flex size-12 shrink-0 items-center justify-center rounded-full orvix-gradient text-white shadow-md transition active:scale-95 disabled:opacity-60"
            >
              <IoSend className="size-5 translate-x-0.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={recorder.startRecording}
              title="Record voice note"
              className="flex size-12 shrink-0 items-center justify-center rounded-full orvix-gradient text-white shadow-md transition active:scale-95"
            >
              <IoMic className="size-[23px]" />
            </button>
          )}
        </form>
      ) : (
        /* Desktop Input Bar: full-width floating rounded pill over wallpaper */
        <form onSubmit={handleSubmit} className="px-3 pb-2.5 pt-1">
          <div className="flex min-h-[52px] w-full items-end gap-1 rounded-[26px] bg-white px-2 py-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.10)] dark:border dark:border-white/[0.07] dark:bg-[#1b1b21] dark:shadow-[0_4px_18px_rgba(0,0,0,0.38)]">
            <button
              ref={attachBtnRef}
              type="button"
              onClick={() => {
                setAttachOpen((v) => !v);
                setEmojiOpen(false);
              }}
              className="flex size-10 shrink-0 items-center justify-center rounded-full text-wa-icon transition hover:bg-wa-hover hover:text-wa-text cursor-pointer"
              title="Attach"
            >
              <IoAttach className="size-[22px] -rotate-45" />
            </button>

            <button
              ref={emojiBtnRef}
              type="button"
              onClick={() => {
                setEmojiOpen((v) => !v);
                setAttachOpen(false);
              }}
              className="flex size-10 shrink-0 items-center justify-center rounded-full text-wa-icon transition hover:bg-wa-hover hover:text-wa-text cursor-pointer"
              title="Emoji"
            >
              <BsEmojiSmile className="size-[21px]" />
            </button>

            <textarea
              ref={inputRef}
              rows={1}
              value={text}
              onChange={handleTextChange}
              onKeyDown={handleKeyDown}
              onFocus={() => {
                setEmojiOpen(false);
                setAttachOpen(false);
              }}
              placeholder="Type a message"
              className="min-w-0 flex-1 resize-none bg-transparent px-1.5 py-[9px] text-[15px] leading-[22px] text-wa-text caret-[#0088F8] placeholder:text-wa-text-secondary focus:outline-none wa-scrollbar"
            />

            {text.trim() || editingMessage ? (
              <button
                type="submit"
                disabled={sending}
                title="Send"
                className="flex size-10 shrink-0 items-center justify-center rounded-full orvix-gradient text-white transition hover:brightness-110 disabled:opacity-60 cursor-pointer"
              >
                <IoSend className="size-[18px] translate-x-0.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={recorder.startRecording}
                title="Record voice note"
                className="flex size-10 shrink-0 items-center justify-center rounded-full text-wa-icon transition hover:bg-wa-hover hover:text-wa-text cursor-pointer"
              >
                <IoMic className="size-[21px]" />
              </button>
            )}
          </div>
        </form>
      )}

      {/* Attachment Preview & View-Once Modal */}
      <AttachmentPreviewModal
        file={pendingFile}
        onClose={() => setPendingFile(null)}
        onSend={handleSendAttachment}
        sending={sending}
      />
    </div>
  );
}
