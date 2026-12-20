import { Router } from "express";
import { googleAuth, getMe, logout } from "../controllers/authController.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

router.post("/google", googleAuth);
router.get("/me", requireAuth, getMe);
router.post("/logout", requireAuth, logout);

export default router;
