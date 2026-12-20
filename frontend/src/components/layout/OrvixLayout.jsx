import React, { useMemo } from "react";
import { useUIStore } from "@/store/useUIStore";
import { useChatStore } from "@/store/useChatStore";
import { NavRail } from "./NavRail";
import { MobileBottomNav } from "./MobileBottomNav";
import { EmptyChatPane } from "./EmptyChatPane";
import { ChatList } from "@/components/sidebar/ChatList";
import { NewChatModal } from "@/components/sidebar/NewChatModal";
import { NewGroupModal } from "@/components/sidebar/NewGroupModal";
import { ChatWindow } from "@/components/chat/ChatWindow";
import { ForwardModal } from "@/components/chat/ForwardModal";
import { ViewOnceModal } from "@/components/chat/ViewOnceModal";
import { ContextDrawer } from "@/components/drawer/ContextDrawer";
import { StarredMessagesDrawer } from "@/components/drawer/StarredMessagesDrawer";
import { StatusPanel } from "@/components/status/StatusPanel";
import { CreateStatusModal } from "@/components/status/CreateStatusModal";
import { StatusViewer } from "@/components/status/StatusViewer";
import { CallsPanel } from "@/components/calls/CallsPanel";
import { IncomingCallModal } from "@/components/calls/IncomingCallModal";
import { ActiveCallOverlay } from "@/components/calls/ActiveCallOverlay";
import { SettingsPanel } from "@/components/settings/SettingsPanel";
import { ProfilePanel } from "@/components/settings/ProfilePanel";
import { ImageLightbox } from "@/components/common/ImageLightbox";
import { cn } from "@/lib/utils";

export function OrvixLayout() {
  const activeTab = useUIStore((s) => s.activeTab);
  const setActiveTab = useUIStore((s) => s.setActiveTab);
  const conversations = useChatStore((s) => s.conversations);
  const activeConversationId = useChatStore((s) => s.activeConversationId);

  const activeConversation = useMemo(
    () => conversations.find((c) => c._id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

  const renderLeftPanel = () => {
    switch (activeTab) {
      case "status":
        return <StatusPanel />;
      case "groups":
        return <ChatList mode="groups" />;
      case "archived":
        return <ChatList mode="archived" />;
      case "calls":
        return <CallsPanel />;
      case "settings":
        return <SettingsPanel />;
      case "profile":
        return <ProfilePanel />;
      case "starred":
        return <StarredMessagesDrawer onBack={() => setActiveTab("chats")} />;
      case "chats":
      default:
        return <ChatList mode="chats" />;
    }
  };

  return (
    <div className="flex h-full w-full overflow-hidden bg-wa-app-bg">
      {/* Desktop Navigation Rail */}
      <NavRail />

      {/* Left Sidebar Panel — full-width on mobile when no chat is open */}
      <div
        className={cn(
          "h-full w-full flex-col border-r border-wa-border bg-wa-panel md:flex md:w-[340px] md:shrink-0 lg:w-[380px] xl:w-[410px]",
          activeConversation ? "hidden md:flex" : "flex"
        )}
      >
        <div className="min-h-0 flex-1 overflow-hidden">{renderLeftPanel()}</div>
        {/* Mobile bottom navigation bar only shown on list screens */}
        {!activeConversation && <MobileBottomNav />}
      </div>

      {/* Main Chat Pane — full-screen on mobile when a chat is selected */}
      <div
        className={cn(
          "h-full min-w-0 flex-1 overflow-hidden",
          activeConversation ? "flex" : "hidden md:flex"
        )}
      >
        {activeConversation ? (
          <>
            <ChatWindow conversation={activeConversation} />
            <ContextDrawer conversation={activeConversation} />
          </>
        ) : (
          <EmptyChatPane />
        )}
      </div>

      {/* Global Modals & Overlays */}
      <NewChatModal />
      <NewGroupModal />
      <CreateStatusModal />
      <StatusViewer />
      <ForwardModal />
      <ViewOnceModal />
      <ImageLightbox />
      <IncomingCallModal />
      <ActiveCallOverlay />
    </div>
  );
}
