import mongoose from "mongoose";

const TweetSchema = new mongoose.Schema(
  {
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    content: {
      type: String,
      required: true,
      trim: true,
    },

    // 🖼️ Image Tweet
    image: {
      type: String,
      default: null,
    },

    imagePublicId: {
      type: String,
      default: null,
    },

    // 🔊 Audio Tweet
    audioUrl: {
      type: String,
      default: null,
    },

    audioPublicId: {
      type: String,
      default: null,
    },

    audioDuration: {
      type: Number, // seconds
      default: null,
      max: 300, // ⛔ 5 minutes max (extra safety)
    },

    audioBytes: {
      type: Number,
      default: null,
    },

    audioFormat: {
      type: String,
      default: null,
    },

    audioUploadedAt: {
      type: Date,
      default: null,
    },

    isAudioTweet: {
      type: Boolean,
      default: false,
    },

    // 🔔 Keyword-based notification flag
    hasKeyword: {
      type: Boolean,
      default: false,
    },

    likes: {
      type: Number,
      default: 0,
    },

    retweets: {
      type: Number,
      default: 0,
    },

    comments: {
      type: Number,
      default: 0,
    },

    likedBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    retweetedBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    isEdited: {
      type: Boolean,
      default: false,
    },

    editedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true, // createdAt & updatedAt
  }
);

TweetSchema.index({ createdAt: -1 });
TweetSchema.index({ author: 1, createdAt: -1 });

// Prevent model overwrite error in Next / Nodemon
export default mongoose.models.Tweet ||
  mongoose.model("Tweet", TweetSchema);
