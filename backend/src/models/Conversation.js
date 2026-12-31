import mongoose from "mongoose";

const clearedBySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    clearedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const conversationSchema = new mongoose.Schema(
  {
    isGroup: {
      type: Boolean,
      default: false,
      index: true,
    },
    groupName: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "",
    },
    groupIcon: {
      type: String,
      default: "",
    },
    groupIconPublicId: {
      type: String,
      default: "",
    },
    groupDescription: {
      type: String,
      trim: true,
      maxlength: 512,
      default: "",
    },
    participants: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
    ],
    admins: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    lastMessage: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    clearedBy: {
      type: [clearedBySchema],
      default: [],
    },
    // Soft-deleted chat list entries per user (for deleting a group or 1:1 chat thread)
    deletedFor: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    // First-time 1:1 message request workflow (groups & legacy chats default to "accepted")
    requestStatus: {
      type: String,
      enum: ["accepted", "pending", "declined"],
      default: "accepted",
      index: true,
    },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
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

conversationSchema.index({ participants: 1, lastMessageAt: -1 });
conversationSchema.index({ isGroup: 1, participants: 1 });

export const Conversation = mongoose.model("Conversation", conversationSchema);
