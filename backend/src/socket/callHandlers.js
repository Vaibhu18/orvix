import { CallLog } from "../models/CallLog.js";
import { User } from "../models/User.js";
import { Conversation } from "../models/Conversation.js";
import { notifyIncomingCall, notifyMissedCall } from "../utils/pushNotifications.js";

// Active calls in memory: callId -> { callId, callerId, callerInfo, callType, conversationId, isGroupCall, participants: Set<string>, invited: Set<string>, userMap: Map<string, object>, startedAt, answeredAt }
const activeCalls = new Map();

function normalizeUserDoc(u) {
  if (!u) return null;
  return {
    _id: (u._id || u).toString(),
    name: u.name || "Unknown",
    avatar: u.avatar || "",
    email: u.email || "",
  };
}

function getCallParticipantList(call) {
  const seen = new Set();
  const list = [];
  const allIds = [...call.participants, ...call.invited];
  for (const id of allIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const doc = call.userMap?.get(id);
    if (doc) list.push(doc);
  }
  return list;
}

export function registerCallHandlers(io, socket) {
  const userId = socket.user._id.toString();

  /**
   * Look up an active ringing call (used when a user taps a background call notification)
   */
  socket.on("call:get-active", ({ callId }, callback) => {
    const call = activeCalls.get(callId);
    if (!call) {
      return callback?.({ active: false });
    }
    const isMember = call.invited.has(userId) || call.participants.has(userId);
    if (!isMember) {
      return callback?.({ active: false });
    }
    return callback?.({
      active: true,
      call: {
        callId: call.callId,
        conversationId: call.conversationId,
        callType: call.callType,
        isGroupCall: call.isGroupCall,
        caller: call.callerInfo,
        participants: getCallParticipantList(call),
        invitedIds: Array.from(call.invited),
        joinedIds: Array.from(call.participants),
      },
    });
  });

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

      // Block 1-to-1 calling until message request is accepted
      if (!isGroupCall && targets.length === 1) {
        const directConv = await Conversation.findOne({
          isGroup: false,
          participants: { $all: [socket.user._id, targets[0]], $size: 2 },
        })
          .select("requestStatus")
          .lean();
        if (directConv?.requestStatus && directConv.requestStatus !== "accepted") {
          return callback?.({
            error:
              directConv.requestStatus === "declined"
                ? "This message request was declined."
                : "Calling is disabled until the message request is accepted.",
          });
        }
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

      const callerInfo = normalizeUserDoc(socket.user);
      const receiverDocs = (
        await User.find({ _id: { $in: targets } })
          .select("name avatar email isOnline")
          .lean()
      ).map(normalizeUserDoc);

      const userMap = new Map();
      userMap.set(userId, callerInfo);
      receiverDocs.forEach((doc) => {
        if (doc?._id) userMap.set(doc._id, doc);
      });

      const callId = callLog._id.toString();
      const callEntry = {
        callId,
        callerId: userId,
        callerInfo,
        callType: callLog.callType,
        conversationId: conversationId || null,
        isGroupCall: callLog.isGroupCall,
        participants: new Set([userId]),
        invited: new Set(targets),
        userMap,
        startedAt: Date.now(),
        answeredAt: null,
      };
      activeCalls.set(callId, callEntry);

      const allParticipants = getCallParticipantList(callEntry);

      targets.forEach((tid) => {
        io.to(`user:${tid}`).emit("call:incoming", {
          callId,
          conversationId,
          callType: callLog.callType,
          isGroupCall: callLog.isGroupCall,
          caller: callerInfo,
          participants: allParticipants,
          invitedIds: Array.from(callEntry.invited),
          joinedIds: Array.from(callEntry.participants),
        });
      });

      // Push high-priority notification so killed/backgrounded mobile apps ring immediately
      notifyIncomingCall({
        targetUserIds: targets,
        callId,
        conversationId,
        callType: callLog.callType,
        isGroupCall: callLog.isGroupCall,
        caller: callerInfo,
        participants: allParticipants,
      }).catch(() => {});

      callback?.({
        callId,
        callLog,
        participants: allParticipants,
      });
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

      const userInfo = normalizeUserDoc(socket.user);
      if (call.userMap) call.userMap.set(userId, userInfo);

      if (!call.answeredAt) {
        call.answeredAt = Date.now();
        await CallLog.findByIdAndUpdate(callId, {
          status: "answered",
          answeredAt: new Date(call.answeredAt),
        });
      }

      const allParticipants = getCallParticipantList(call);
      const joinedIds = Array.from(call.participants);
      const invitedIds = Array.from(call.invited);

      // Notify existing participants so they can establish WebRTC peer connection with the new joiner
      existingParticipants.forEach((pid) => {
        io.to(`user:${pid}`).emit("call:accepted", {
          callId,
          userId,
          user: userInfo,
          existingParticipants,
          participants: allParticipants,
          joinedIds,
          invitedIds,
        });
      });

      // Tell the joining user who is already in the call with full participant metadata
      socket.emit("call:participants", {
        callId,
        participantIds: existingParticipants,
        participants: allParticipants,
        joinedIds,
        invitedIds,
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

      const targetDoc = normalizeUserDoc(
        await User.findById(tid).select("name avatar email").lean()
      );
      if (targetDoc && call.userMap) call.userMap.set(tid, targetDoc);

      const inviterInfo = normalizeUserDoc(socket.user);
      const allParticipants = getCallParticipantList(call);
      const joinedIds = Array.from(call.participants);
      const invitedIds = Array.from(call.invited);

      io.to(`user:${tid}`).emit("call:incoming", {
        callId,
        conversationId: call.conversationId,
        callType: call.callType,
        isGroupCall: true,
        caller: inviterInfo,
        participants: allParticipants,
        joinedIds,
        invitedIds,
      });

      notifyIncomingCall({
        targetUserIds: [tid],
        callId,
        conversationId: call.conversationId,
        callType: call.callType,
        isGroupCall: true,
        caller: inviterInfo,
        participants: allParticipants,
      }).catch(() => {});

      call.participants.forEach((pid) => {
        io.to(`user:${pid}`).emit("call:participant-invited", {
          callId,
          targetUserId: tid,
          user: targetDoc,
          participants: allParticipants,
          joinedIds,
          invitedIds,
        });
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

      const unansweredInvited = !call.answeredAt ? Array.from(call.invited).filter((id) => id !== userId) : [];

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

        if (!call.answeredAt && unansweredInvited.length > 0) {
          notifyMissedCall({
            targetUserIds: unansweredInvited,
            callId,
            conversationId: call.conversationId,
            callType: call.callType,
            caller: call.callerInfo,
          }).catch(() => {});
        }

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
