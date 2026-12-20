import { Status } from "../models/Status.js";
import { uploadBufferToCloudinary, deleteFromCloudinary } from "../utils/cloudinaryHelper.js";

/**
 * GET /api/statuses
 * Returns all active (non-expired) statuses grouped into { myStatuses, others }.
 */
export async function getStatuses(req, res, next) {
  try {
    const now = new Date();
    const statuses = await Status.find({
      expiresAt: { $gt: now },
    })
      .populate("userId", "name avatar about")
      .populate("viewers.userId", "name avatar")
      .sort({ createdAt: 1 })
      .lean();

    const uid = req.user._id.toString();
    const myStatuses = [];
    const groupedMap = new Map();

    for (const st of statuses) {
      const ownerId = st.userId?._id?.toString();
      if (!ownerId) continue;

      if (ownerId === uid) {
        myStatuses.push(st);
      } else {
        if (!groupedMap.has(ownerId)) {
          groupedMap.set(ownerId, {
            user: st.userId,
            statuses: [],
            hasUnviewed: false,
            latestAt: st.createdAt,
          });
        }
        const entry = groupedMap.get(ownerId);
        // Hide other users' full viewer lists from non-owners
        const viewedByMe = (st.viewers || []).some(
          (v) => (v.userId?._id || v.userId || "").toString() === uid
        );
        entry.statuses.push({
          ...st,
          viewers: [],
          viewedByMe,
        });
        if (!viewedByMe) entry.hasUnviewed = true;
        entry.latestAt = st.createdAt;
      }
    }

    const others = Array.from(groupedMap.values()).sort((a, b) => {
      if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
      return new Date(b.latestAt) - new Date(a.latestAt);
    });

    res.json({ myStatuses, others });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/statuses
 * Create a text status or media (image/video) status that expires in 24h.
 */
export async function createStatus(req, res, next) {
  try {
    const { type = "text", content = "", backgroundColor = "#5008C8", font = "sans", caption = "" } = req.body;
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    let statusData = {
      userId: req.user._id,
      type,
      backgroundColor,
      font,
      caption: caption.trim(),
      expiresAt,
    };

    if (req.file) {
      const isVideo = req.file.mimetype.startsWith("video/");
      const resourceType = isVideo ? "video" : "image";
      const uploaded = await uploadBufferToCloudinary(req.file.buffer, {
        folder: "orvix/statuses",
        resourceType,
      });

      statusData.type = isVideo ? "video" : "image";
      statusData.mediaUrl = uploaded.url;
      statusData.mediaPublicId = uploaded.publicId;
      statusData.mediaResourceType = resourceType;
    } else {
      if (!content.trim()) {
        return res.status(400).json({ message: "Status text cannot be empty." });
      }
      statusData.type = "text";
      statusData.content = content.trim();
    }

    const created = await Status.create(statusData);
    const populated = await Status.findById(created._id)
      .populate("userId", "name avatar about")
      .populate("viewers.userId", "name avatar")
      .lean();

    const io = req.app.get("io");
    if (io) {
      io.emit("status:new", {
        ...populated,
        viewers: [],
        ownerId: req.user._id.toString(),
      });
    }

    res.status(201).json({ status: populated });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/statuses/:id/view
 */
export async function markStatusViewed(req, res, next) {
  try {
    const status = await Status.findById(req.params.id);
    if (!status) return res.status(404).json({ message: "Status not found or expired." });

    const uid = req.user._id.toString();
    if (status.userId.toString() === uid) {
      return res.json({ status: "owner" });
    }

    const alreadyViewed = status.viewers.some((v) => v.userId.toString() === uid);
    if (!alreadyViewed) {
      const viewedAt = new Date();
      status.viewers.push({ userId: req.user._id, viewedAt });
      await status.save();

      const io = req.app.get("io");
      if (io) {
        io.to(`user:${status.userId.toString()}`).emit("status:viewed", {
          statusId: status._id.toString(),
          viewer: {
            userId: {
              _id: req.user._id,
              name: req.user.name,
              avatar: req.user.avatar,
            },
            viewedAt,
          },
        });
      }
    }

    res.json({ viewed: true });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/statuses/:id
 */
export async function deleteStatus(req, res, next) {
  try {
    const status = await Status.findById(req.params.id);
    if (!status) return res.status(404).json({ message: "Status not found." });

    if (status.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "You can only delete your own statuses." });
    }

    if (status.mediaPublicId) {
      await deleteFromCloudinary(status.mediaPublicId, status.mediaResourceType || "image");
    }

    await Status.findByIdAndDelete(status._id);

    const io = req.app.get("io");
    if (io) {
      io.emit("status:deleted", {
        statusId: status._id.toString(),
        ownerId: req.user._id.toString(),
      });
    }

    res.json({ message: "Status deleted." });
  } catch (err) {
    next(err);
  }
}
