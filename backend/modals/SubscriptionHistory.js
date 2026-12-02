import mongoose from "mongoose";

const SubscriptionHistorySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    plan: {
      type: String,
      enum: ["FREE", "BRONZE", "SILVER", "GOLD"],
      required: true,
    },
    priceInr: {
      type: Number,
      default: 0,
    },
    tweetLimit: {
      type: Number,
      required: true,
    },
    startDate: {
      type: Date,
      default: Date.now,
    },
    endDate: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ["ACTIVE", "EXPIRED", "UPGRADED", "CANCELLED"],
      default: "ACTIVE",
    },
    transactionId: {
      type: String,
      default: null,
    },
    razorpayOrderId: {
      type: String,
      default: null,
    },
    razorpayPaymentId: {
      type: String,
      default: null,
    },
    invoiceNumber: {
      type: String,
      default: null,
    },
    source: {
      type: String,
      enum: ["razorpay", "admin", "expiry", "registration"],
      default: "razorpay",
    },
  },
  { timestamps: true }
);

SubscriptionHistorySchema.index({ userId: 1, createdAt: -1 });

export default mongoose.models.SubscriptionHistory ||
  mongoose.model("SubscriptionHistory", SubscriptionHistorySchema);
