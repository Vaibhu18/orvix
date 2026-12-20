import { CallLog } from "../models/CallLog.js";
import { User } from "../models/User.js";

// Active calls in memory: callId -> { callLogId, callerId, callType, conversationId, isGroupCall, participants: Set<string>, startedAt, answeredAt }
const activeCalls = new Map();

export function registerCallHandlers(io, socket) {
  const userId = socket.user._id.toString();

  /**
   * Initiate a 1-to-1 or group voice/video call
   */
  socket.on("call:initiate", async ({ targetUserIds, conversationId, callType, isGroupCall = false }, callback) => {
    try {
      const targets = Array.from(new Set((targetUserIds || []).map((id) => id.toString()))).filter(
        (id) => id && id !== userId
      );

      if (targets.length === 0) {
        return callback?.({ error: "No valid recipients specified." });
      }

      const callLog = await CallLog.create({
        callerId: socket.user._id,
        receiverIds: targets,
        conversationId: conversationId || null,
        callType: callType === "video" ? "video" : "voice",
        isGroupCall: Boolean(isGroupCall || targets.length > 1),
        status: "ringing",
        startedAt: new Date(),
      });

      const callId = callLog._id.toString();
      activeCalls.set(callId, {
        callId,
        callerId: userId,
        callType: callLog.callType,
        conversationId: conversationId || null,
        isGroupCall: callLog.isGroupCall,
        participants: new Set([userId]),
        invited: new Set(targets),
        startedAt: Date.now(),
        answeredAt: null,
      });

      const callerInfo = {
        _id: socket.user._id,
        name: socket.user.name,
        avatar: socket.user.avatar,
        email: socket.user.email,
      };

      const receiverDocs = await User.find({ _id: { $in: targets } })
        .select("name avatar email isOnline")
        .lean();

      targets.forEach((tid) => {
        io.to(`user:${tid}`).emit("call:incoming", {
          callId,
          conversationId,
          callType: callLog.callType,
          isGroupCall: callLog.isGroupCall,
          caller: callerInfo,
          participants: [callerInfo, ...receiverDocs],
        });
      });

      callback?.({ callId, callLog });
    } catch (err) {
      console.error("[Call] initiate error:", err.message);
      callback?.({ error: "Failed to initiate call." });
    }
  });

  /**
   * Callee accepts an incoming call
   */
  socket.on("call:accept", async ({ callId }) => {
    try {
      const call = activeCalls.get(callId);
      if (!call) {
        socket.emit("call:ended", { callId, reason: "ended" });
        return;
      }

      const existingParticipants = Array.from(call.participants);
      call.participants.add(userId);
      call.invited.delete(userId);

      if (!call.answeredAt) {
        call.answeredAt = Date.now();
        await CallLog.findByIdAndUpdate(callId, {
          status: "answered",
          answeredAt: new Date(call.answeredAt),
        });
      }

      const userInfo = {
        _id: socket.user._id,
        name: socket.user.name,
        avatar: socket.user.avatar,
        email: socket.user.email,
      };

      // Notify existing participants so they can establish WebRTC peer connection with the new joiner
      existingParticipants.forEach((pid) => {
        io.to(`user:${pid}`).emit("call:accepted", {
          callId,
          userId,
          user: userInfo,
          existingParticipants,
        });
      });

      // Tell the joining user who is already in the call
      socket.emit("call:participants", {
        callId,
        participantIds: existingParticipants,
      });
    } catch (err) {
      console.error("[Call] accept error:", err.message);
    }
  });

  /**
   * Callee declines an incoming call
   */
  socket.on("call:decline", async ({ callId, reason = "declined" }) => {
    try {
      const call = activeCalls.get(callId);
      if (!call) return;

      call.invited.delete(userId);

      if (call.participants.size <= 1 && call.invited.size === 0) {
        await CallLog.findByIdAndUpdate(callId, {
          status: reason === "busy" ? "busy" : "declined",
          endedAt: new Date(),
        });
        io.to(`user:${call.callerId}`).emit("call:declined", { callId, userId, reason });
        activeCalls.delete(callId);
      } else {
        io.to(`user:${call.callerId}`).emit("call:user-declined", { callId, userId, reason });
      }
    } catch (err) {
      console.error("[Call] decline error:", err.message);
    }
  });

  /**
   * Caller invites an additional participant mid-call (escalate to group call)
   */
  socket.on("call:add-participant", async ({ callId, targetUserId }) => {
    try {
      const call = activeCalls.get(callId);
      const tid = targetUserId?.toString();
      if (!call || !tid || call.participants.has(tid)) return;

      call.isGroupCall = true;
      call.invited.add(tid);

      await CallLog.findByIdAndUpdate(callId, {
        isGroupCall: true,
        $addToSet: { receiverIds: tid },
      });

      const participantDocs = await User.find({
        _id: { $in: Array.from(call.participants) },
      })
        .select("name avatar email")
        .lean();

      io.to(`user:${tid}`).emit("call:incoming", {
        callId,
        conversationId: call.conversationId,
        callType: call.callType,
        isGroupCall: true,
        caller: {
          _id: socket.user._id,
          name: socket.user.name,
          avatar: socket.user.avatar,
          email: socket.user.email,
        },
        participants: participantDocs,
      });

      call.participants.forEach((pid) => {
        io.to(`user:${pid}`).emit("call:participant-invited", { callId, targetUserId: tid });
      });
    } catch (err) {
      console.error("[Call] add-participant error:", err.message);
    }
  });

  /**
   * End or leave an active call
   */
  socket.on("call:end", async ({ callId, status: endReason }) => {
    try {
      const call = activeCalls.get(callId);
      if (!call) return;

      call.participants.delete(userId);
      call.invited.delete(userId);

      // For 1-to-1 calls or when only <=1 participant left (and nobody invited), terminate call
      if (!call.isGroupCall || (call.participants.size <= 1 && call.invited.size === 0)) {
        const endedAt = new Date();
        const duration = call.answeredAt
          ? Math.max(0, Math.round((Date.now() - call.answeredAt) / 1000))
          : 0;
        const finalStatus = call.answeredAt
          ? "answered"
          : endReason === "missed"
          ? "missed"
          : "cancelled";

        await CallLog.findByIdAndUpdate(callId, {
          status: finalStatus,
          duration,
          endedAt,
        });

        const notifyIds = new Set([...call.participants, ...call.invited, call.callerId]);
        notifyIds.delete(userId);
        notifyIds.forEach((pid) => {
          io.to(`user:${pid}`).emit("call:ended", {
            callId,
            endedBy: userId,
            reason: finalStatus,
            duration,
          });
        });

        activeCalls.delete(callId);
      } else {
        // Group call: just inform remaining participants this peer left
        call.participants.forEach((pid) => {
          io.to(`user:${pid}`).emit("call:user-left", { callId, userId });
        });
      }
    } catch (err) {
      console.error("[Call] end error:", err.message);
    }
  });

  /**
   * WebRTC SDP Offer / Answer / ICE Candidate relays (mesh P2P)
   */
  socket.on("webrtc:offer", ({ callId, targetUserId, offer }) => {
    if (!targetUserId || !offer) return;
    io.to(`user:${targetUserId}`).emit("webrtc:offer", {
      callId,
      fromUserId: userId,
      fromUser: {
        _id: socket.user._id,
        name: socket.user.name,
        avatar: socket.user.avatar,
      },
      offer,
    });
  });

  socket.on("webrtc:answer", ({ callId, targetUserId, answer }) => {
    if (!targetUserId || !answer) return;
    io.to(`user:${targetUserId}`).emit("webrtc:answer", {
      callId,
      fromUserId: userId,
      answer,
    });
  });

  socket.on("webrtc:ice-candidate", ({ callId, targetUserId, candidate }) => {
    if (!targetUserId || !candidate) return;
    io.to(`user:${targetUserId}`).emit("webrtc:ice-candidate", {
      callId,
      fromUserId: userId,
      candidate,
    });
  });

  /**
   * Sync mute/camera/screen-share status inside call UI
   */
  socket.on("call:media-state", ({ callId, audioEnabled, videoEnabled, screenSharing }) => {
    const call = activeCalls.get(callId);
    if (!call) return;
    call.participants.forEach((pid) => {
      if (pid !== userId) {
        io.to(`user:${pid}`).emit("call:media-state", {
          callId,
          userId,
          audioEnabled,
          videoEnabled,
          screenSharing,
        });
      }
    });
  });

  /**
   * Clean up if user disconnects mid-call
   */
  socket.on("disconnect", async () => {
    for (const [callId, call] of activeCalls.entries()) {
      if (call.participants.has(userId) || call.invited.has(userId)) {
        call.participants.delete(userId);
        call.invited.delete(userId);
        if (call.participants.size <= 1 && call.invited.size === 0) {
          const duration = call.answeredAt
            ? Math.max(0, Math.round((Date.now() - call.answeredAt) / 1000))
            : 0;
          await CallLog.findByIdAndUpdate(callId, {
            status: call.answeredAt ? "answered" : "missed",
            duration,
            endedAt: new Date(),
          });
          const remaining = new Set([...call.participants, ...call.invited]);
          remaining.forEach((pid) => {
            io.to(`user:${pid}`).emit("call:ended", {
              callId,
              endedBy: userId,
              reason: "disconnected",
              duration,
            });
          });
          activeCalls.delete(callId);
        } else {
          call.participants.forEach((pid) => {
            io.to(`user:${pid}`).emit("call:user-left", { callId, userId });
          });
        }
      }
    }
  });
}
