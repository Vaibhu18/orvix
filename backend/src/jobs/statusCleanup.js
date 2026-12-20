import cron from "node-cron";
import { Status } from "../models/Status.js";
import { deleteFromCloudinary } from "../utils/cloudinaryHelper.js";
import { env } from "../config/env.js";

/**
 * Deletes expired statuses (>24h old) and removes their associated Cloudinary assets.
 * MongoDB TTL index acts as a secondary safety net (+15m buffer).
 */
export async function runStatusCleanup(io) {
  try {
    const now = new Date();
    const expiredStatuses = await Status.find({ expiresAt: { $lte: now } })
      .select("_id userId mediaPublicId mediaResourceType")
      .lean();

    if (expiredStatuses.length === 0) return;

    console.log(`[StatusCleanup] Cleaning up ${expiredStatuses.length} expired status(es)...`);

    await Promise.allSettled(
      expiredStatuses.map(async (st) => {
        if (st.mediaPublicId) {
          await deleteFromCloudinary(st.mediaPublicId, st.mediaResourceType || "image");
        }
      })
    );

    const ids = expiredStatuses.map((s) => s._id);
    await Status.deleteMany({ _id: { $in: ids } });

    if (io) {
      expiredStatuses.forEach((st) => {
        io.emit("status:deleted", {
          statusId: st._id.toString(),
          ownerId: st.userId.toString(),
        });
      });
    }

    console.log(`[StatusCleanup] Removed ${expiredStatuses.length} expired status(es).`);
  } catch (err) {
    console.error("[StatusCleanup] Error:", err.message);
  }
}

export function startStatusCleanupJob(io) {
  // Run once shortly after startup to catch any statuses missed during downtime/cold starts
  setTimeout(() => runStatusCleanup(io), 5000);

  const task = cron.schedule(env.statusCleanupCron, () => {
    runStatusCleanup(io);
  });

  console.log(`[StatusCleanup] Scheduled with cron: "${env.statusCleanupCron}"`);
  return task;
}
