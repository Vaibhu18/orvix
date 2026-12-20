import { CallLog } from "../models/CallLog.js";
import { env } from "../config/env.js";

/**
 * GET /api/calls/ice-servers
 * Returns STUN and optional TURN ICE server config for WebRTC.
 */
export function getIceServers(_req, res) {
  const iceServers = env.webrtc.stunUrls.map((url) => ({ urls: url }));

  if (env.webrtc.turnUrl) {
    const turnConfig = { urls: env.webrtc.turnUrl };
    if (env.webrtc.turnUsername) turnConfig.username = env.webrtc.turnUsername;
    if (env.webrtc.turnCredential) turnConfig.credential = env.webrtc.turnCredential;
    iceServers.push(turnConfig);
  }

  res.json({ iceServers });
}

/**
 * GET /api/calls
 * Returns call history for the current user.
 */
export async function getCallLogs(req, res, next) {
  try {
    const uid = req.user._id;
    const calls = await CallLog.find({
      deletedFor: { $ne: uid },
      $or: [{ callerId: uid }, { receiverIds: uid }],
    })
      .populate("callerId", "name email avatar isOnline")
      .populate("receiverIds", "name email avatar isOnline")
      .populate("conversationId", "isGroup groupName groupIcon")
      .sort({ startedAt: -1 })
      .limit(100)
      .lean();

    res.json({ calls });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/calls/:id
 */
export async function deleteCallLog(req, res, next) {
  try {
    const call = await CallLog.findById(req.params.id);
    if (!call) return res.status(404).json({ message: "Call log not found." });

    const uid = req.user._id.toString();
    const isMember =
      call.callerId.toString() === uid ||
      call.receiverIds.some((r) => r.toString() === uid);
    if (!isMember) return res.status(403).json({ message: "Forbidden." });

    if (!call.deletedFor.some((d) => d.toString() === uid)) {
      call.deletedFor.push(req.user._id);
      await call.save();
    }

    res.json({ message: "Call log removed." });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/calls/clear/all
 */
export async function clearCallLogs(req, res, next) {
  try {
    const uid = req.user._id;
    await CallLog.updateMany(
      {
        $or: [{ callerId: uid }, { receiverIds: uid }],
        deletedFor: { $ne: uid },
      },
      { $addToSet: { deletedFor: uid } }
    );
    res.json({ message: "Call history cleared." });
  } catch (err) {
    next(err);
  }
}
