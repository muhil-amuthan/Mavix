import mongoose from "mongoose";

const UserSchema = new mongoose.Schema(
  {
    firebaseUid: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },

    username: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    },

    displayName: {
      type: String,
      required: true,
      trim: true,
    },

    avatar: {
      type: String,
      required: true,
    },

    avatarPublicId: {
      type: String,
      default: null,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
    },

    phone: {
      type: String,
      default: "",
      trim: true,
    },

    phoneVerified: {
      type: Boolean,
      default: false,
    },

    interests: {
      type: [String],
      default: [],
    },

    onboardingCompleted: {
      type: Boolean,
      default: false,
    },

    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
    },

    isVerified: {
      type: Boolean,
      default: false,
    },

    verifiedBadge: {
      type: String,
      enum: ["none", "blue", "gold", "admin"],
      default: "none",
    },

    accountStatus: {
      type: String,
      enum: ["active", "suspended", "deactivated"],
      default: "active",
    },

    password: {
      type: String,
      required: true,
    },

    bio: {
      type: String,
      default: "",
      maxlength: 160,
    },

    location: {
      type: String,
      default: "",
    },

    website: {
      type: String,
      default: "",
    },

    joinedDate: {
      type: Date,
      default: Date.now,
    },

    notificationsEnabled: {
      type: Boolean,
      default: true,
    },

    preferredLanguage: {
      type: String,
      enum: ["en", "es", "hi", "pt", "zh", "fr"],
      default: "en",
    },

    emailVerified: {
      type: Boolean,
      default: false,
    },

    hasLocalPassword: {
      type: Boolean,
      default: false,
    },

    passwordChangedAt: {
      type: Date,
      default: null,
    },

    /* PASSWORD RESET CONTROL */

    lastPasswordResetRequest: {
      type: Date,
      default: null,
    },

    lastPasswordResetDateKey: {
      type: String,
      default: null,
    },

    /* SUBSCRIPTION SYSTEM */

    subscription: {
      type: String,
      default: "free",
    },

    tweetsThisMonth: {
      type: Number,
      default: 0,
    },

    tweetQuotaResetAt: {
      type: Date,
      default: null,
    },

    subscriptionExpiry: {
      type: Date,
      default: null,
    },

    /* SOCIAL GRAPH */

    followers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    following: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
  },
  {
    timestamps: true,
  }
);

UserSchema.index({ phone: 1 }, { sparse: true });
UserSchema.index({ subscription: 1 });

export default mongoose.models.User || mongoose.model("User", UserSchema);