import mongoose from "mongoose";

const reactionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    emoji: {
      type: String,
      required: true,
      maxlength: 16,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const receiptSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    at: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const statusQuoteSchema = new mongoose.Schema(
  {
    statusId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Status",
    },
    type: {
      type: String,
      enum: ["text", "image", "video"],
    },
    content: { type: String, default: "" },
    mediaUrl: { type: String, default: "" },
    backgroundColor: { type: String, default: "" },
    caption: { type: String, default: "" },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema(
  {
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
      index: true,
    },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["text", "image", "video", "audio", "document", "system"],
      default: "text",
      index: true,
    },
    text: {
      type: String,
      default: "",
      maxlength: 10000,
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
      enum: ["", "image", "video", "raw"],
      default: "",
    },
    fileName: {
      type: String,
      default: "",
    },
    fileSize: {
      type: Number,
      default: 0,
    },
    mimeType: {
      type: String,
      default: "",
    },
    duration: {
      type: Number,
      default: 0, // seconds (for audio / video)
    },
    waveform: {
      type: [Number],
      default: [],
    },
    isViewOnce: {
      type: Boolean,
      default: false,
    },
    viewedBy: {
      type: [receiptSchema],
      default: [],
    },
    replyTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },
    statusQuote: {
      type: statusQuoteSchema,
      default: null,
    },
    isForwarded: {
      type: Boolean,
      default: false,
    },
    reactions: {
      type: [reactionSchema],
      default: [],
    },
    isEdited: {
      type: Boolean,
      default: false,
    },
    editedAt: {
      type: Date,
      default: null,
    },
    isDeletedForEveryone: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    deletedFor: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    starredBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    deliveredTo: {
      type: [receiptSchema],
      default: [],
    },
    readBy: {
      type: [receiptSchema],
      default: [],
    },
    status: {
      type: String,
      enum: ["sent", "delivered", "read"],
      default: "sent",
    },
    clientTempId: {
      type: String,
      default: "",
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

messageSchema.index({ conversationId: 1, createdAt: -1 });
messageSchema.index({ starredBy: 1, createdAt: -1 });
messageSchema.index({ conversationId: 1, text: "text" });

export const Message = mongoose.model("Message", messageSchema);
