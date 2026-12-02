import mongoose from "mongoose";

const LoginSessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    sessionId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    browser: {
      type: String,
      required: true,
    },
    browserVersion: {
      type: String,
      default: "Unknown",
    },
    browserDisplay: {
      type: String,
      default: "Unknown",
    },
    os: {
      type: String,
      required: true,
    },
    deviceCategory: {
      type: String,
      enum: ["Desktop", "Laptop", "Mobile"],
      required: true,
    },
    ipAddress: {
      type: String,
      default: "unknown",
    },
    authMethod: {
      type: String,
      enum: ["password", "google", "local-password"],
      default: "password",
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedReason: {
      type: String,
      default: null,
    },
    lastActivityAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 },
    },
  },
  { timestamps: true }
);

LoginSessionSchema.index({ userId: 1, isActive: 1, createdAt: -1 });

export default mongoose.models.LoginSession ||
  mongoose.model("LoginSession", LoginSessionSchema);
