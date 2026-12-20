import mongoose from "mongoose";

const callLogSchema = new mongoose.Schema(
  {
    callerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    receiverIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
    ],
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      default: null,
    },
    callType: {
      type: String,
      enum: ["voice", "video"],
      required: true,
    },
    isGroupCall: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ["ringing", "missed", "answered", "declined", "busy", "cancelled"],
      default: "ringing",
    },
    duration: {
      type: Number,
      default: 0, // seconds
    },
    startedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    answeredAt: {
      type: Date,
      default: null,
    },
    endedAt: {
      type: Date,
      default: null,
    },
    deletedFor: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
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

callLogSchema.index({ callerId: 1, startedAt: -1 });
callLogSchema.index({ receiverIds: 1, startedAt: -1 });

export const CallLog = mongoose.model("CallLog", callLogSchema);
