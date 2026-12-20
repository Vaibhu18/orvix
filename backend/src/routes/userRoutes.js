import { Router } from "express";
import {
  searchUsers,
  updateProfile,
  updateAvatar,
  removeAvatar,
  updatePrivacy,
  updateChatPreferences,
} from "../controllers/userController.js";
import { requireAuth } from "../middleware/auth.js";
import { uploadAvatar } from "../middleware/upload.js";

const router = Router();
router.use(requireAuth);

router.get("/search", searchUsers);
router.patch("/profile", updateProfile);
router.post("/avatar", uploadAvatar.single("avatar"), updateAvatar);
router.delete("/avatar", removeAvatar);
router.patch("/privacy", updatePrivacy);
router.patch("/chat-preferences/:conversationId", updateChatPreferences);

export default router;
