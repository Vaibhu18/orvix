import React from "react";
import { useUIStore } from "@/store/useUIStore";
import { ContactInfoDrawer } from "./ContactInfoDrawer";
import { GroupInfoDrawer } from "./GroupInfoDrawer";
import { SearchMessagesDrawer } from "./SearchMessagesDrawer";
import { StarredMessagesDrawer } from "./StarredMessagesDrawer";
import { MessageInfoDrawer } from "./MessageInfoDrawer";

export function ContextDrawer({ conversation }) {
  const contextDrawer = useUIStore((s) => s.contextDrawer);
  if (!contextDrawer || !conversation) return null;

  return (
    <aside className="fixed inset-0 z-30 w-full border-l border-wa-border bg-wa-panel lg:static lg:w-[360px] lg:shrink-0 xl:w-[400px]">
      {contextDrawer.type === "contact" && <ContactInfoDrawer conversation={conversation} />}
      {contextDrawer.type === "group" && <GroupInfoDrawer conversation={conversation} />}
      {contextDrawer.type === "search" && <SearchMessagesDrawer conversation={conversation} />}
      {contextDrawer.type === "starred" && <StarredMessagesDrawer conversation={conversation} />}
      {contextDrawer.type === "message-info" && (
        <MessageInfoDrawer message={contextDrawer.data} />
      )}
    </aside>
  );
}
