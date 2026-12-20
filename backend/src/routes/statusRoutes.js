import { Router } from "express";
import {
  getStatuses,
  createStatus,
  markStatusViewed,
  deleteStatus,
} from "../controllers/statusController.js";
import { requireAuth } from "../middleware/auth.js";
import { uploadMedia } from "../middleware/upload.js";

const router = Router();
router.use(requireAuth);

router.get("/", getStatuses);
router.post("/", uploadMedia.single("media"), createStatus);
router.post("/:id/view", markStatusViewed);
router.delete("/:id", deleteStatus);

export default router;
