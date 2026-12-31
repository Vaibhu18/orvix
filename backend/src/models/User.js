import mongoose from "mongoose";

const privacySchema = new mongoose.Schema(
  {
    lastSeen: {
      type: String,
      enum: ["everyone", "contacts", "nobody"],
      default: "everyone",
    },
    profilePhoto: {
      type: String,
      enum: ["everyone", "contacts", "nobody"],
      default: "everyone",
    },
    about: {
      type: String,
      enum: ["everyone", "contacts", "nobody"],
      default: "everyone",
    },
    readReceipts: {
      type: Boolean,
      default: true,
    },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    googleId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    avatar: {
      type: String,
      default: "",
    },
    avatarPublicId: {
      type: String,
      default: "",
    },
    about: {
      type: String,
      default: "Hey there! I am using Orvix.",
      maxlength: 139,
      trim: true,
    },
    phone: {
      type: String,
      default: "",
      trim: true,
    },
    isOnline: {
      type: Boolean,
      default: false,
      index: true,
    },
    lastSeen: {
      type: Date,
      default: Date.now,
    },
    privacy: {
      type: privacySchema,
      default: () => ({}),
    },
    pinnedChats: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Conversation",
      },
    ],
    archivedChats: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Conversation",
      },
    ],
    mutedChats: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Conversation",
      },
    ],
    favoriteChats: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Conversation",
      },
    ],
    markedUnreadChats: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Conversation",
      },
    ],
    pushTokens: [
      {
        token: { type: String, required: true, trim: true },
        platform: { type: String, enum: ["android", "ios", "web", "unknown"], default: "android" },
        updatedAt: { type: Date, default: Date.now },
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

userSchema.index({ name: "text", email: "text" });

export const User = mongoose.model("User", userSchema);
