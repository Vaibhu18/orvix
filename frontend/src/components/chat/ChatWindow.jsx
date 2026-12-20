import React, { useState } from "react";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";
import { ChatHeader } from "./ChatHeader";
import { MessageList } from "./MessageList";
import { MessageInput } from "./MessageInput";
import { ConfirmModal } from "@/components/common/ConfirmModal";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/services/api";
import { toast } from "@/store/useToastStore";

const EMPTY_MESSAGES = [];

export function ChatWindow({ conversation }) {
  const user = useAuthStore((s) => s.user);
  const messages = useChatStore((s) => s.messagesByConv[conversation._id]) ?? EMPTY_MESSAGES;
  const clearChatMessages = useChatStore((s) => s.clearChatMessages);
  const removeConversation = useChatStore((s) => s.removeConversation);

  const [clearOpen, setClearOpen] = useState(false);
  const [deleteChatOpen, setDeleteChatOpen] = useState(false);
  const [deleteMsgTarget, setDeleteMsgTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  const myId = user?._id?.toString();
  const isAdmin =
    conversation.isGroup &&
    (conversation.admins || []).some((a) => (a?._id || a)?.toString() === myId);

  const canDeleteForEveryone =
    deleteMsgTarget &&
    !deleteMsgTarget.isDeletedForEveryone &&
    ((deleteMsgTarget.senderId?._id || deleteMsgTarget.senderId)?.toString() === myId || isAdmin);

  const handleClearChat = async () => {
    setBusy(true);
    try {
      await api.post(`/conversations/${conversation._id}/clear`);
      clearChatMessages(conversation._id);
      setClearOpen(false);
      toast.success("Chat cleared");
    } catch (err) {
      toast.error(err.userMessage || "Failed to clear chat");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteChat = async () => {
    setBusy(true);
    try {
      await api.delete(`/conversations/${conversation._id}`);
      removeConversation(conversation._id);
      setDeleteChatOpen(false);
      toast.success(conversation.isGroup ? "Group deleted" : "Chat deleted");
    } catch (err) {
      toast.error(err.userMessage || "Failed to delete chat");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteMessage = async (scope) => {
    if (!deleteMsgTarget) return;
    setBusy(true);
    try {
      await api.delete(`/messages/${deleteMsgTarget._id}`, { data: { scope } });
      if (scope === "me") {
        useChatStore.getState().removeMessageForMe({
          messageId: deleteMsgTarget._id,
          conversationId: conversation._id,
        });
      }
      setDeleteMsgTarget(null);
    } catch (err) {
      toast.error(err.userMessage || "Failed to delete message");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-wa-chat-bg">
      <ChatHeader
        conversation={conversation}
        onClearChatRequest={() => setClearOpen(true)}
        onDeleteChatRequest={() => setDeleteChatOpen(true)}
      />

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden wa-chat-wallpaper">
        <MessageList
          conversation={conversation}
          messages={messages}
          onDeleteRequest={setDeleteMsgTarget}
        />

        <MessageInput conversation={conversation} />
      </div>

      {/* Clear Chat Confirmation */}
      <ConfirmModal
        open={clearOpen}
        onOpenChange={setClearOpen}
        title="Clear this chat?"
        description="This will remove all messages in this chat for you. Other participants will still keep their copy."
        confirmLabel="Clear chat"
        destructive
        loading={busy}
        onConfirm={handleClearChat}
      />

      {/* Delete Chat Confirmation */}
      <ConfirmModal
        open={deleteChatOpen}
        onOpenChange={setDeleteChatOpen}
        title={conversation.isGroup ? "Delete this group?" : "Delete this chat?"}
        description={
          conversation.isGroup && isAdmin
            ? "As admin, this will permanently delete the group and all its messages for everyone."
            : "This chat will be removed from your chat list."
        }
        confirmLabel="Delete"
        destructive
        loading={busy}
        onConfirm={handleDeleteChat}
      />

      {/* Delete Message Modal (Delete for Me / Delete for Everyone) */}
      <Dialog
        open={Boolean(deleteMsgTarget)}
        onOpenChange={(open) => !open && setDeleteMsgTarget(null)}
      >
        <DialogContent className="max-w-xs" showClose={false}>
          <DialogHeader>
            <DialogTitle className="text-base">Delete message?</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-end gap-1.5 pt-2">
            {canDeleteForEveryone && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleDeleteMessage("everyone")}
                className="w-full rounded-full px-4 py-2 text-right text-sm font-medium text-wa-teal hover:bg-wa-hover cursor-pointer"
              >
                Delete for everyone
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => handleDeleteMessage("me")}
              className="w-full rounded-full px-4 py-2 text-right text-sm font-medium text-wa-teal hover:bg-wa-hover cursor-pointer"
            >
              Delete for me
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setDeleteMsgTarget(null)}
              className="w-full rounded-full px-4 py-2 text-right text-sm text-wa-text-secondary hover:bg-wa-hover cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
