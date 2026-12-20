import { Router } from "express";
import {
  getIceServers,
  getCallLogs,
  deleteCallLog,
  clearCallLogs,
} from "../controllers/callController.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

router.get("/ice-servers", getIceServers);
router.get("/", getCallLogs);
router.delete("/clear/all", clearCallLogs);
router.delete("/:id", deleteCallLog);

export default router;
