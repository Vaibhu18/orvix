import mongoose from "mongoose";

const viewerSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    viewedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const statusSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["text", "image", "video"],
      required: true,
    },
    content: {
      type: String,
      default: "",
      maxlength: 700,
    },
    font: {
      type: String,
      default: "sans",
    },
    mediaUrl: {
      type: String,
      default: "",
    },
    mediaPublicId: {
      type: String,
      default: "",
    },
    mediaResourceType: {
      type: String,
      enum: ["", "image", "video"],
      default: "",
    },
    backgroundColor: {
      type: String,
      default: "#5008C8",
    },
    caption: {
      type: String,
      default: "",
      maxlength: 500,
    },
    viewers: {
      type: [viewerSchema],
      default: [],
    },
    // Auto-delete after 24 hours. Note: node-cron also runs BEFORE expiry window
    // to reliably clean up Cloudinary media assets before MongoDB TTL removes docs.
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// MongoDB TTL index: slightly padded (+15 min) or exact 0s so cron cleans up Cloudinary reliably first
statusSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 60 * 15 });
statusSchema.index({ userId: 1, createdAt: 1 });

export const Status = mongoose.model("Status", statusSchema);
