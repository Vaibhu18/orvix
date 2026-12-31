import { Router } from "express";
import {
  listConversations,
  getConversation,
  getOrCreateDirect,
  createGroup,
  updateGroup,
  addMembers,
  removeMember,
  toggleAdmin,
  exitGroup,
  deleteConversation,
  clearChat,
  acceptMessageRequest,
  declineMessageRequest,
} from "../controllers/conversationController.js";
import { requireAuth } from "../middleware/auth.js";
import { uploadAvatar } from "../middleware/upload.js";

const router = Router();
router.use(requireAuth);

router.get("/", listConversations);
router.post("/direct", getOrCreateDirect);
router.post("/group", uploadAvatar.single("groupIcon"), createGroup);
router.get("/:id", getConversation);
router.post("/:id/request/accept", acceptMessageRequest);
router.post("/:id/request/decline", declineMessageRequest);
router.patch("/:id/group", uploadAvatar.single("groupIcon"), updateGroup);
router.post("/:id/members", addMembers);
router.delete("/:id/members/:memberId", removeMember);
router.patch("/:id/admins", toggleAdmin);
router.post("/:id/exit", exitGroup);
router.post("/:id/clear", clearChat);
router.delete("/:id", deleteConversation);

export default router;
