import { Message } from "../models/Message.js";
import { Conversation } from "../models/Conversation.js";

/**
 * Creates a system event message inside a conversation (e.g. group created, member added/removed)
 * and broadcasts it to all participants via Socket.IO.
 */
export async function createSystemMessage({ conversationId, actorId, text, io }) {
  const message = await Message.create({
    conversationId,
    senderId: actorId,
    type: "system",
    text,
    status: "read",
  });

  await Conversation.findByIdAndUpdate(conversationId, {
    lastMessage: message._id,
    lastMessageAt: message.createdAt,
  });

  const populated = await Message.findById(message._id)
    .populate("senderId", "name avatar email")
    .lean();

  if (io) {
    io.to(`conv:${conversationId}`).emit("message:new", populated);
  }

  return populated;
}
