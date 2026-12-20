import { Router } from "express";
import {
  getMessages,
  sendMessage,
  openViewOnce,
  editMessage,
  deleteMessage,
  reactToMessage,
  toggleStarMessage,
  getStarredMessages,
  forwardMessage,
  searchMessagesInChat,
  getSharedMedia,
  markConversationRead,
} from "../controllers/messageController.js";
import { requireAuth } from "../middleware/auth.js";
import { uploadMedia } from "../middleware/upload.js";

const router = Router();
router.use(requireAuth);

router.get("/starred/all", getStarredMessages);
router.post("/", uploadMedia.single("file"), sendMessage);
router.get("/:conversationId/search", searchMessagesInChat);
router.get("/:conversationId/media", getSharedMedia);
router.post("/:conversationId/read", markConversationRead);
router.get("/:conversationId", getMessages);
router.post("/:id/view-once", openViewOnce);
router.patch("/:id/edit", editMessage);
router.post("/:id/react", reactToMessage);
router.post("/:id/star", toggleStarMessage);
router.post("/:id/forward", forwardMessage);
router.delete("/:id", deleteMessage);

export default router;
