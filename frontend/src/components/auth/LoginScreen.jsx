import React, { useState } from "react";
import { useGoogleLogin } from "@react-oauth/google";
import { useAuthStore } from "@/store/useAuthStore";
import { useUIStore } from "@/store/useUIStore";
import { toast } from "@/store/useToastStore";
import { OrvixLogo } from "@/components/common/OrvixLogo";
import { FcGoogle } from "react-icons/fc";
import { IoLockClosedOutline, IoSunnyOutline, IoMoonOutline, IoCheckmarkCircleOutline } from "react-icons/io5";

function GoogleSignInButton({ onSuccess, onError, disabled }) {
  const [busy, setBusy] = useState(false);

  const login = useGoogleLogin({
    onSuccess: async (tokenResponse) => {
      setBusy(true);
      try {
        await onSuccess({ accessToken: tokenResponse.access_token });
      } catch (err) {
        onError(err);
      } finally {
        setBusy(false);
      }
    },
    onError: (err) => {
      setBusy(false);
      onError(err);
    },
  });

  return (
    <button
      type="button"
      disabled={disabled || busy}
      onClick={() => login()}
      className="flex w-full items-center justify-center gap-3 rounded-full border border-wa-border bg-white px-6 py-3.5 text-[15px] font-medium text-[#111b21] shadow-sm transition-all hover:bg-[#f5f6f6] hover:shadow-md active:scale-[0.99] disabled:opacity-60 cursor-pointer"
    >
      <FcGoogle className="size-5" />
      <span>{busy ? "Signing you in..." : "Continue with Google"}</span>
    </button>
  );
}

export function LoginScreen() {
  const loginWithGoogle = useAuthStore((s) => s.loginWithGoogle);
  const theme = useUIStore((s) => s.theme);
  const toggleTheme = useUIStore((s) => s.toggleTheme);
  const [errorMsg, setErrorMsg] = useState("");
  const hasGoogleClientId = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

  const handleSuccess = async ({ accessToken, credential }) => {
    setErrorMsg("");
    await loginWithGoogle({ accessToken, credential });
    toast.success("Welcome to Orvix!");
  };

  const handleError = (err) => {
    const msg =
      err?.userMessage ||
      err?.error_description ||
      "Google sign-in failed. Please verify your Google Client ID and try again.";
    setErrorMsg(msg);
    toast.error(msg);
  };

  return (
    <div className="h-full w-full overflow-y-auto overflow-x-hidden bg-wa-app-bg text-wa-text wa-scrollbar">
      <div className="flex min-h-full w-full flex-col">
        {/* Orvix gradient top header strip */}
        <div className="h-[164px] md:h-[220px] w-full shrink-0 orvix-gradient">
          <div className="mx-auto flex max-w-[1000px] items-center justify-between px-4 pt-5 md:px-6 md:pt-7 text-white">
            <OrvixLogo
              variant="full"
              mono
              iconClassName="size-8 md:size-9 text-white"
              textClassName="text-[20px] md:text-[22px] text-white"
            />
            <button
              type="button"
              onClick={toggleTheme}
              className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm transition hover:bg-white/25 cursor-pointer"
              title="Toggle Light/Dark theme"
            >
              {theme === "dark" ? <IoSunnyOutline className="size-4" /> : <IoMoonOutline className="size-4" />}
              <span className="whitespace-nowrap">{theme === "dark" ? "Light mode" : "Dark mode"}</span>
            </button>
          </div>
        </div>

        {/* Main elevated onboarding card */}
        <div className="mx-auto -mt-[84px] md:-mt-[120px] mb-6 md:mb-10 w-[calc(100%-1.5rem)] sm:w-[calc(100%-2rem)] max-w-[920px] rounded-2xl border border-wa-border bg-wa-panel p-5 sm:p-8 md:p-12 shadow-2xl">
          <div className="grid gap-7 md:gap-10 md:grid-cols-[1.2fr_1fr] md:items-center">
            <div className="order-2 md:order-1">
              <h1 className="text-xl sm:text-2xl font-light text-wa-text md:text-[28px]">
                Use Orvix on your web &amp; mobile
              </h1>
              <p className="mt-2.5 md:mt-3 text-[14px] md:text-[15px] leading-relaxed text-wa-text-secondary">
                Fast, real-time messaging with voice notes, view-once media, 24-hour status updates,
                groups, and HD WebRTC voice &amp; video calling.
              </p>

              <ul className="mt-5 md:mt-6 space-y-2.5 md:space-y-3 text-[13.5px] md:text-[14px] text-wa-text">
                {[
                  "1-to-1 & Group chats with typing, presence & read receipts",
                  "View-once photos/videos, voice notes, reactions & replies",
                  "Peer-to-peer WebRTC voice, video & screen-share calls",
                  "24-hour Status stories with viewer list & auto-expiry",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <IoCheckmarkCircleOutline className="mt-0.5 size-5 shrink-0 text-wa-teal" />
                    <span className="text-wa-text-secondary">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="order-1 md:order-2 flex flex-col items-center justify-center rounded-2xl border border-wa-border bg-wa-header/60 p-6 md:p-7 text-center">
              <div className="mb-4 md:mb-5 flex items-center justify-center">
                <OrvixLogo className="size-16 md:size-20 drop-shadow-md" />
              </div>

              <h2 className="text-lg font-medium text-wa-text">Sign in to get started</h2>
              <p className="mt-1.5 mb-5 md:mb-6 text-xs text-wa-text-secondary">
                Continue securely with your Google account. Your profile is created automatically on
                first login.
              </p>

              {hasGoogleClientId ? (
                <GoogleSignInButton onSuccess={handleSuccess} onError={handleError} />
              ) : (
                <div className="w-full rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-left text-xs text-amber-700 dark:text-amber-300">
                  <p className="font-semibold">VITE_GOOGLE_CLIENT_ID not configured</p>
                  <p className="mt-1">
                    Add your Google OAuth Client ID to <code>frontend/.env</code> and{" "}
                    <code>backend/.env</code> to enable Google Sign-In.
                  </p>
                </div>
              )}

              {errorMsg && (
                <p className="mt-3 text-xs text-wa-danger">{errorMsg}</p>
              )}

              <div className="mt-5 md:mt-6 flex items-center gap-1.5 text-[11px] text-wa-text-secondary">
                <IoLockClosedOutline className="size-3.5 shrink-0" />
                <span>Your personal messages are protected in transit</span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="mt-auto pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] pt-2 text-center text-[13px] text-wa-text-secondary select-none">
          <span>Powered by </span>
          <span className="font-semibold bg-gradient-to-r from-[#0088F8] via-[#2040F0] to-[#7818F8] bg-clip-text text-transparent">
            vcode.dev
          </span>
        </footer>
      </div>
    </div>
  );
}
