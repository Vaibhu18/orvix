import { Router } from "express";
import {
  googleAuth,
  startMobileGoogleAuth,
  mobileGoogleAuthCallback,
  exchangeMobileGoogleAuth,
  getMe,
  logout,
} from "../controllers/authController.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

router.post("/google", googleAuth);
router.get("/google/mobile/start", startMobileGoogleAuth);
router.get("/google/mobile/callback", mobileGoogleAuthCallback);
router.post("/google/mobile/exchange", exchangeMobileGoogleAuth);
router.get("/me", requireAuth, getMe);
router.post("/logout", requireAuth, logout);

export default router;
