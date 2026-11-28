import mongoose from "mongoose";

const SubscriptionPlanSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      enum: ["BRONZE", "SILVER", "GOLD"],
      required: true,
      unique: true,
    },
    label: {
      type: String,
      required: true,
      trim: true,
    },
    priceInr: {
      type: Number,
      required: true,
      min: 1,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 100,
    },
    tweetLimit: {
      type: Number,
      required: true,
    },
    durationDays: {
      type: Number,
      default: 30,
      min: 1,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    features: {
      type: [String],
      default: [],
    },
    badgeText: {
      type: String,
      default: "",
    },
    highlighted: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

export default mongoose.models.SubscriptionPlan ||
  mongoose.model("SubscriptionPlan", SubscriptionPlanSchema);
