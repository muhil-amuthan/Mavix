import mongoose from "mongoose";

const MediaUploadSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    category: {
      type: String,
      enum: ["audio", "image", "avatar"],
      required: true,
    },
    publicId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    url: {
      type: String,
      required: true,
    },
    format: {
      type: String,
      default: null,
    },
    bytes: {
      type: Number,
      default: 0,
    },
    durationSeconds: {
      type: Number,
      default: null,
    },
    verifiedByOtp: {
      type: Boolean,
      default: false,
    },
    consumedByTweetId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tweet",
      default: null,
    },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  },
  { timestamps: true }
);

export default mongoose.models.MediaUpload ||
  mongoose.model("MediaUpload", MediaUploadSchema);
