import mongoose from "mongoose";

const LoginHistorySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    sessionId: {
      type: String,
      default: null,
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
    userAgent: {
      type: String,
      default: "",
    },
    authMethod: {
      type: String,
      enum: ["password", "google", "local-password"],
      default: "password",
    },
    status: {
      type: String,
      enum: [
        "SUCCESS",
        "BLOCKED_MOBILE_WINDOW",
        "OTP_PENDING",
        "OTP_FAILED",
        "REVOKED",
      ],
      default: "SUCCESS",
    },
    failureReason: {
      type: String,
      default: null,
    },
    loginAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { timestamps: true }
);

LoginHistorySchema.index({ userId: 1, loginAt: -1 });

export default mongoose.models.LoginHistory ||
  mongoose.model("LoginHistory", LoginHistorySchema);
