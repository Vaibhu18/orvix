import React, { useEffect } from "react";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";
import { useStatusStore } from "@/store/useStatusStore";
import { useCallStore } from "@/store/useCallStore";
import { useSocket } from "@/hooks/useSocket";
import { useWebRTC } from "@/hooks/useWebRTC";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { OrvixLayout } from "@/components/layout/OrvixLayout";
import { ToastContainer } from "@/components/common/ToastContainer";
import { OrvixLogo } from "@/components/common/OrvixLogo";

function AuthenticatedApp() {
  useSocket();
  useWebRTC();

  const fetchConversations = useChatStore((s) => s.fetchConversations);
  const fetchStatuses = useStatusStore((s) => s.fetchStatuses);
  const fetchCallLogs = useCallStore((s) => s.fetchCallLogs);

  useEffect(() => {
    fetchConversations();
    fetchStatuses();
    fetchCallLogs();
  }, []);

  return <OrvixLayout />;
}

export default function App() {
  const user = useAuthStore((s) => s.user);
  const loading = useAuthStore((s) => s.loading);
  const checkAuth = useAuthStore((s) => s.checkAuth);

  useEffect(() => {
    checkAuth();
  }, []);

  if (loading) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-wa-panel text-wa-text select-none">
        <OrvixLogo className="size-20 animate-pulse drop-shadow-md" />
        <OrvixLogo
          variant="wordmark"
          className="mt-4"
          textClassName="text-2xl text-wa-text"
        />
        <div className="mt-5 h-1 w-44 overflow-hidden rounded-full bg-wa-search">
          <div className="h-full w-1/2 rounded-full bg-wa-teal animate-pulse" />
        </div>
        <p className="mt-3 text-xs text-wa-text-secondary">Loading Orvix...</p>
      </div>
    );
  }

  return (
    <>
      {user ? <AuthenticatedApp /> : <LoginScreen />}
      <ToastContainer />
    </>
  );
}
