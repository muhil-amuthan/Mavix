import express from "express";
import mongoose from "mongoose";
import User from "../modals/user.js";
import Tweet from "../modals/Tweet.js";
import Comment from "../modals/Comment.js";
import Notification from "../modals/Notification.js";
import Report from "../modals/Report.js";
import Subscription from "../modals/Subscription.js";
import requireAuthUser, {
  optionalAuthUser,
  requireActiveUser,
} from "../middlewares/requireAuthUser.js";
import { createRateLimiter } from "../middlewares/rateLimiter.js";
import { issueOtp, validateAndConsumeOtp } from "../services/otpService.js";
import { createNotification } from "../utils/createNotification.js";
import { deleteMediaAsset, isOwnedPublicId } from "../services/mediaService.js";
import { getOrCreateSiteContent } from "../services/contentService.js";
import {
  MAX_TWEET_LENGTH,
  SUGGESTED_INTERESTS,
  validateUsername,
  validateAndNormalizePhone,
  validateInterests,
} from "../utils/validation.js";
import {
  computeEffectivePlan,
  formatSafeUser,
} from "../utils/userSerializer.js";

const router = express.Router();

const PUBLIC_USER_FIELDS =
  "_id username displayName avatar bio location website joinedDate createdAt followers following interests isVerified verifiedBadge subscription subscriptionExpiry accountStatus phoneVerified onboardingCompleted";

const AUTHOR_POPULATE_FIELDS =
  "_id username displayName avatar isVerified verifiedBadge subscription subscriptionExpiry";

function serializePublicUser(u, { currentUserFollowingSet = null, currentUserInterests = [] } = {}) {
  const obj = typeof u.toObject === "function" ? u.toObject() : { ...u };
  const effectivePlan = computeEffectivePlan(obj);
  const hasGoldBadge = effectivePlan === "gold";
  const effectiveBadge = obj.isVerified
    ? obj.verifiedBadge && obj.verifiedBadge !== "none"
      ? obj.verifiedBadge
      : "blue"
    : hasGoldBadge
    ? "gold"
    : "none";

  const sharedInterests = Array.isArray(currentUserInterests) && currentUserInterests.length > 0 && Array.isArray(obj.interests)
    ? obj.interests.filter((item) => currentUserInterests.includes(item))
    : [];

  return {
    ...obj,
    subscription: effectivePlan,
    hasGoldBadge,
    effectiveBadge,
    followersCount: obj.followers?.length || 0,
    followingCount: obj.following?.length || 0,
    ...(currentUserFollowingSet
      ? { isFollowing: currentUserFollowingSet.has(String(obj._id)) }
      : {}),
    ...(currentUserInterests.length > 0
      ? { sharedInterests, sharedInterestsCount: sharedInterests.length }
      : {}),
  };
}

function serializeAuthor(authorDoc) {
  if (!authorDoc) return authorDoc;
  return serializePublicUser(authorDoc);
}

export function serializeTweetDoc(tweetDoc) {
  const obj = typeof tweetDoc.toObject === "function" ? tweetDoc.toObject() : { ...tweetDoc };
  if (obj.author && typeof obj.author === "object") {
    obj.author = serializeAuthor(obj.author);
  }
  return obj;
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

/* ============================================================================
   0. PUBLIC SITE CONTENT & INTERESTS / USERNAME AVAILABILITY
   ============================================================================ */

/** GET /api/content — Admin-managed website branding, about, mission, contact & footer */
router.get("/content", async (req, res) => {
  try {
    const content = await getOrCreateSiteContent();
    return res.json(content);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/** GET /api/interests — Suggested onboarding interests */
router.get("/interests", (req, res) => {
  return res.json(SUGGESTED_INTERESTS);
});

/** GET /api/users/check-username?username=...&excludeUserId=... */
router.get("/users/check-username", async (req, res) => {
  try {
    const raw = req.query.username;
    const excludeUserId = req.query.excludeUserId;
    const validation = validateUsername(raw);

    if (!validation.valid) {
      return res.json({
        valid: false,
        available: false,
        normalized: validation.normalized,
        error: validation.error,
      });
    }

    const query = {
      username: new RegExp(`^${escapeRegex(validation.normalized)}$`, "i"),
    };
    if (excludeUserId && isValidObjectId(excludeUserId)) {
      query._id = { $ne: excludeUserId };
    }

    const existing = await User.findOne(query).select("_id");
    return res.json({
      valid: true,
      available: !existing,
      normalized: validation.normalized,
      error: existing ? "Username is already taken" : undefined,
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/** POST /api/users/complete-onboarding — Complete Google or legacy incomplete profile */
router.post(
  "/users/complete-onboarding",
  requireAuthUser,
  requireActiveUser,
  async (req, res) => {
    try {
      const displayName =
        typeof req.body?.displayName === "string"
          ? req.body.displayName.trim()
          : "";
      if (displayName.length < 2) {
        return res
          .status(400)
          .json({ error: "Full name must be at least 2 characters" });
      }

      const usernameCheck = validateUsername(req.body?.username);
      if (!usernameCheck.valid) {
        return res.status(400).json({ error: usernameCheck.error });
      }

      const duplicateUsername = await User.findOne({
        username: new RegExp(`^${escapeRegex(usernameCheck.normalized)}$`, "i"),
        _id: { $ne: req.currentUser._id },
      }).select("_id");

      if (duplicateUsername) {
        return res.status(409).json({
          error: "Username is already taken",
          code: "USERNAME_EXISTS",
        });
      }

      const phoneCheck = validateAndNormalizePhone(req.body?.phone);
      if (!phoneCheck.valid) {
        return res.status(400).json({ error: phoneCheck.error });
      }

      const interestsCheck = validateInterests(req.body?.interests, {
        minRequired: 2,
      });
      if (!interestsCheck.valid) {
        return res.status(400).json({ error: interestsCheck.error });
      }

      const phoneChanged = req.currentUser.phone !== phoneCheck.normalized;

      const updated = await User.findByIdAndUpdate(
        req.currentUser._id,
        {
          $set: {
            displayName,
            username: usernameCheck.normalized,
            phone: phoneCheck.normalized,
            phoneVerified: phoneChanged ? false : Boolean(req.currentUser.phoneVerified),
            interests: interestsCheck.interests,
            onboardingCompleted: true,
          },
        },
        { new: true, runValidators: true }
      ).select("-password");

      return res.json(formatSafeUser(updated));
    } catch (error) {
      if (error?.code === 11000) {
        return res.status(409).json({ error: "Username is already taken" });
      }
      return res.status(500).json({ error: error.message });
    }
  }
);

const phoneOtpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyGenerator: (req) => `phone-otp:${req.currentUser?._id || req.ip}`,
  message: "Too many mobile verification attempts. Please wait a few minutes.",
});

/** POST /api/users/phone/send-otp — Send SMS OTP to verify user's registered phone */
router.post(
  "/users/phone/send-otp",
  requireAuthUser,
  requireActiveUser,
  phoneOtpLimiter,
  async (req, res) => {
    try {
      const targetPhone = req.currentUser.phone;
      if (!targetPhone) {
        return res.status(400).json({
          code: "PHONE_MISSING",
          error: "Add a mobile number in your profile first.",
        });
      }

      const result = await issueOtp({
        channel: "sms",
        target: targetPhone,
        userId: req.currentUser._id,
        purpose: "phone-verification",
        purposeLabel: "Mobile Number Verification",
      });

      return res.json({
        sent: true,
        expiresAt: result.expiresAt,
        message: "Verification OTP sent to your registered mobile number",
      });
    } catch (error) {
      return res.status(error.statusCode || 500).json({
        ...(error.code ? { code: error.code } : {}),
        error: error.message || "Failed to send mobile verification OTP",
      });
    }
  }
);

/** POST /api/users/phone/verify-otp — Verify mobile OTP and mark phoneVerified = true */
router.post(
  "/users/phone/verify-otp",
  requireAuthUser,
  requireActiveUser,
  phoneOtpLimiter,
  async (req, res) => {
    try {
      const targetPhone = req.currentUser.phone;
      const otp = String(req.body?.otp || "").trim();

      if (!targetPhone) {
        return res.status(400).json({
          verified: false,
          error: "No mobile number registered on account",
        });
      }

      await validateAndConsumeOtp({
        channel: "sms",
        target: targetPhone,
        otp,
        purpose: "phone-verification",
      });

      const updatedUser = await User.findByIdAndUpdate(
        req.currentUser._id,
        { $set: { phoneVerified: true } },
        { new: true }
      ).select("-password");

      return res.json({
        verified: true,
        user: formatSafeUser(updatedUser),
      });
    } catch (error) {
      return res.status(error.statusCode || 400).json({
        verified: false,
        error: error.message || "Invalid or expired OTP",
      });
    }
  }
);

/* ============================================================================
   1. FOLLOW / UNFOLLOW & USER PROFILES
   ============================================================================ */

/** GET /api/users/suggestions — list users personalized by shared interests */
router.get("/users/suggestions", requireAuthUser, async (req, res) => {
  try {
    const users = await User.find({
      _id: { $ne: req.currentUser._id },
      accountStatus: { $ne: "suspended" },
    })
      .select(PUBLIC_USER_FIELDS)
      .sort({ createdAt: -1 })
      .limit(25);

    const followingSet = new Set(
      (req.currentUser.following || []).map((id) => String(id))
    );
    const myInterests = req.currentUser.interests || [];

    const formatted = users
      .map((u) =>
        serializePublicUser(u, {
          currentUserFollowingSet: followingSet,
          currentUserInterests: myInterests,
        })
      )
      .sort((a, b) => (b.sharedInterestsCount || 0) - (a.sharedInterestsCount || 0))
      .slice(0, 10);

    return res.json(formatted);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/** GET /api/users/:identifier — fetch a user profile by ID or username */
router.get("/users/:identifier", optionalAuthUser, async (req, res) => {
  try {
    const { identifier } = req.params;
    const query = isValidObjectId(identifier)
      ? { _id: identifier }
      : { username: new RegExp(`^${escapeRegex(identifier)}$`, "i") };

    const target = await User.findOne(query).select(PUBLIC_USER_FIELDS);
    if (!target) {
      return res.status(404).json({ error: "User not found" });
    }

    const followingSet = req.currentUser
      ? new Set((req.currentUser.following || []).map((id) => String(id)))
      : null;

    const isFollowing = req.currentUser
      ? (target.followers || []).some(
          (id) => String(id) === String(req.currentUser._id)
        )
      : false;

    const serialized = serializePublicUser(target, {
      currentUserFollowingSet: followingSet,
    });

    return res.json({
      ...serialized,
      isFollowing,
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/** GET /api/users/:identifier/followers — real populated followers list */
router.get("/users/:identifier/followers", optionalAuthUser, async (req, res) => {
  try {
    const { identifier } = req.params;
    const query = isValidObjectId(identifier)
      ? { _id: identifier }
      : { username: new RegExp(`^${escapeRegex(identifier)}$`, "i") };

    const target = await User.findOne(query).populate({
      path: "followers",
      select: PUBLIC_USER_FIELDS,
    });
    if (!target) {
      return res.status(404).json({ error: "User not found" });
    }

    const followingSet = req.currentUser
      ? new Set((req.currentUser.following || []).map((id) => String(id)))
      : new Set();

    return res.json(
      (target.followers || []).map((u) =>
        serializePublicUser(u, { currentUserFollowingSet: followingSet })
      )
    );
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/** GET /api/users/:identifier/following — real populated following list */
router.get("/users/:identifier/following", optionalAuthUser, async (req, res) => {
  try {
    const { identifier } = req.params;
    const query = isValidObjectId(identifier)
      ? { _id: identifier }
      : { username: new RegExp(`^${escapeRegex(identifier)}$`, "i") };

    const target = await User.findOne(query).populate({
      path: "following",
      select: PUBLIC_USER_FIELDS,
    });
    if (!target) {
      return res.status(404).json({ error: "User not found" });
    }

    const followingSet = req.currentUser
      ? new Set((req.currentUser.following || []).map((id) => String(id)))
      : new Set();

    return res.json(
      (target.following || []).map((u) =>
        serializePublicUser(u, { currentUserFollowingSet: followingSet })
      )
    );
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/** GET /api/users/:identifier/replies — real replies/comments authored by user */
router.get("/users/:identifier/replies", async (req, res) => {
  try {
    const { identifier } = req.params;
    const query = isValidObjectId(identifier)
      ? { _id: identifier }
      : { username: new RegExp(`^${escapeRegex(identifier)}$`, "i") };

    const target = await User.findOne(query).select("_id");
    if (!target) {
      return res.status(404).json({ error: "User not found" });
    }

    const comments = await Comment.find({ author: target._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate("author", AUTHOR_POPULATE_FIELDS)
      .populate({
        path: "tweetId",
        select: "_id content author createdAt",
        populate: { path: "author", select: AUTHOR_POPULATE_FIELDS },
      });

    return res.json(
      comments.map((c) => {
        const obj = c.toObject();
        if (obj.author) obj.author = serializeAuthor(obj.author);
        if (obj.tweetId?.author) {
          obj.tweetId.author = serializeAuthor(obj.tweetId.author);
        }
        return obj;
      })
    );
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/** POST /api/users/:id/follow */
router.post(
  "/users/:id/follow",
  requireAuthUser,
  requireActiveUser,
  async (req, res) => {
    try {
      const targetId = req.params.id;
      if (!isValidObjectId(targetId)) {
        return res.status(400).json({ error: "Invalid user ID" });
      }

      if (String(targetId) === String(req.currentUser._id)) {
        return res.status(400).json({ error: "You cannot follow yourself" });
      }

      const target = await User.findById(targetId).select(PUBLIC_USER_FIELDS);
      if (!target) {
        return res.status(404).json({ error: "User not found" });
      }

      const [updatedTarget, updatedCurrent] = await Promise.all([
        User.findByIdAndUpdate(
          targetId,
          { $addToSet: { followers: req.currentUser._id } },
          { new: true }
        ).select(PUBLIC_USER_FIELDS),
        User.findByIdAndUpdate(
          req.currentUser._id,
          { $addToSet: { following: targetId } },
          { new: true }
        ).select("-password"),
      ]);

      await createNotification({
        recipient: target._id,
        sender: req.currentUser._id,
        type: "follow",
      });

      return res.json({
        following: true,
        followersCount: updatedTarget.followers.length,
        followingCount: updatedTarget.following.length,
        currentUserFollowing: updatedCurrent.following,
        targetUser: serializePublicUser(updatedTarget),
      });
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  }
);

/** POST /api/users/:id/unfollow */
router.post(
  "/users/:id/unfollow",
  requireAuthUser,
  requireActiveUser,
  async (req, res) => {
    try {
      const targetId = req.params.id;
      if (!isValidObjectId(targetId)) {
        return res.status(400).json({ error: "Invalid user ID" });
      }

      if (String(targetId) === String(req.currentUser._id)) {
        return res.status(400).json({ error: "You cannot unfollow yourself" });
      }

      const target = await User.findById(targetId).select(PUBLIC_USER_FIELDS);
      if (!target) {
        return res.status(404).json({ error: "User not found" });
      }

      const [updatedTarget, updatedCurrent] = await Promise.all([
        User.findByIdAndUpdate(
          targetId,
          { $pull: { followers: req.currentUser._id } },
          { new: true }
        ).select(PUBLIC_USER_FIELDS),
        User.findByIdAndUpdate(
          req.currentUser._id,
          { $pull: { following: targetId } },
          { new: true }
        ).select("-password"),
      ]);

      return res.json({
        following: false,
        followersCount: updatedTarget.followers.length,
        followingCount: updatedTarget.following.length,
        currentUserFollowing: updatedCurrent.following,
        targetUser: serializePublicUser(updatedTarget),
      });
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  }
);

/* ============================================================================
   2. SEARCH (USERS + TWEETS)
   ============================================================================ */

/** GET /api/search?q=... */
router.get("/search", optionalAuthUser, async (req, res) => {
  try {
    const rawQuery = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!rawQuery) {
      return res.json({ users: [], tweets: [] });
    }

    const regex = new RegExp(escapeRegex(rawQuery), "i");
    const followingSet = new Set(
      (req.currentUser?.following || []).map((id) => String(id))
    );

    const [users, tweets] = await Promise.all([
      User.find({
        $or: [{ username: regex }, { displayName: regex }, { interests: regex }],
      })
        .select(PUBLIC_USER_FIELDS)
        .limit(20),
      Tweet.find({ content: regex })
        .sort({ createdAt: -1 })
        .limit(30)
        .populate("author", AUTHOR_POPULATE_FIELDS),
    ]);

    const formattedUsers = users.map((u) =>
      serializePublicUser(u, { currentUserFollowingSet: followingSet })
    );

    return res.json({
      users: formattedUsers,
      tweets: tweets.map(serializeTweetDoc),
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/* ============================================================================
   3. EDIT, DELETE & REPORT TWEETS
   ============================================================================ */

/** PATCH /api/tweets/:tweetId */
router.patch(
  "/tweets/:tweetId",
  requireAuthUser,
  requireActiveUser,
  async (req, res) => {
    try {
      const { tweetId } = req.params;
      if (!isValidObjectId(tweetId)) {
        return res.status(400).json({ error: "Invalid tweet ID" });
      }

      const content =
        typeof req.body.content === "string" ? req.body.content.trim() : "";
      if (!content) {
        return res.status(400).json({ error: "Tweet content cannot be empty" });
      }
      if (content.length > MAX_TWEET_LENGTH) {
        return res
          .status(400)
          .json({ error: `Tweet content cannot exceed ${MAX_TWEET_LENGTH} characters` });
      }

      const tweet = await Tweet.findById(tweetId);
      if (!tweet) {
        return res.status(404).json({ error: "Tweet not found" });
      }

      if (String(tweet.author) !== String(req.currentUser._id)) {
        return res
          .status(403)
          .json({ error: "You can only edit your own tweets" });
      }

      const KEYWORDS = ["cricket", "science"];
      tweet.content = content;
      tweet.hasKeyword = KEYWORDS.some((k) => content.toLowerCase().includes(k));
      tweet.isEdited = true;
      tweet.editedAt = new Date();

      await tweet.save();
      await tweet.populate("author", AUTHOR_POPULATE_FIELDS);

      return res.json(serializeTweetDoc(tweet));
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  }
);

/** DELETE /api/tweets/:tweetId */
router.delete(
  "/tweets/:tweetId",
  requireAuthUser,
  requireActiveUser,
  async (req, res) => {
    try {
      const { tweetId } = req.params;
      if (!isValidObjectId(tweetId)) {
        return res.status(400).json({ error: "Invalid tweet ID" });
      }

      const tweet = await Tweet.findById(tweetId);
      if (!tweet) {
        return res.status(404).json({ error: "Tweet not found" });
      }

      if (String(tweet.author) !== String(req.currentUser._id)) {
        return res
          .status(403)
          .json({ error: "You can only delete your own tweets" });
      }

      const cleanupTasks = [
        Tweet.deleteOne({ _id: tweetId }),
        Comment.deleteMany({ tweetId }),
        Notification.deleteMany({ tweet: tweetId }),
        Report.deleteMany({ tweetId }),
      ];

      if (
        tweet.imagePublicId &&
        isOwnedPublicId(tweet.imagePublicId, req.currentUser._id)
      ) {
        cleanupTasks.push(deleteMediaAsset(tweet.imagePublicId, "image"));
      }
      if (
        tweet.audioPublicId &&
        isOwnedPublicId(tweet.audioPublicId, req.currentUser._id)
      ) {
        cleanupTasks.push(deleteMediaAsset(tweet.audioPublicId, "video"));
      }

      await Promise.all(cleanupTasks);

      if (req.currentUser.tweetsThisMonth > 0) {
        const decUser = await User.findByIdAndUpdate(
          req.currentUser._id,
          { $inc: { tweetsThisMonth: -1 } },
          { new: true }
        );
        if (decUser) {
          await Subscription.updateOne(
            { userId: req.currentUser._id },
            { $set: { tweetsUsed: Math.max(0, decUser.tweetsThisMonth) } }
          ).catch(() => {});
        }
      }

      return res.json({ deleted: true, tweetId });
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  }
);

/** POST /api/tweets/:tweetId/report — submit post report to admin moderation queue */
router.post(
  "/tweets/:tweetId/report",
  requireAuthUser,
  requireActiveUser,
  async (req, res) => {
    try {
      const { tweetId } = req.params;
      if (!isValidObjectId(tweetId)) {
        return res.status(400).json({ error: "Invalid tweet ID" });
      }

      const tweet = await Tweet.findById(tweetId);
      if (!tweet) {
        return res.status(404).json({ error: "Post not found" });
      }

      const reason =
        typeof req.body?.reason === "string" && req.body.reason.trim()
          ? req.body.reason.trim().slice(0, 120)
          : "Inappropriate content";
      const details =
        typeof req.body?.details === "string"
          ? req.body.details.trim().slice(0, 500)
          : "";

      const existing = await Report.findOne({
        tweetId,
        reporterId: req.currentUser._id,
        status: "OPEN",
      });
      if (existing) {
        return res
          .status(409)
          .json({ error: "You have already reported this post" });
      }

      const report = await Report.create({
        tweetId,
        reporterId: req.currentUser._id,
        reason,
        details,
      });

      return res.status(201).json(report);
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  }
);

/* ============================================================================
   4. COMMENTS
   ============================================================================ */

/** GET /api/tweets/:tweetId/comments */
router.get("/tweets/:tweetId/comments", async (req, res) => {
  try {
    const { tweetId } = req.params;
    if (!isValidObjectId(tweetId)) {
      return res.status(400).json({ error: "Invalid tweet ID" });
    }

    const comments = await Comment.find({ tweetId })
      .sort({ createdAt: 1 })
      .populate("author", AUTHOR_POPULATE_FIELDS);

    return res.json(
      comments.map((c) => {
        const obj = c.toObject();
        if (obj.author) obj.author = serializeAuthor(obj.author);
        return obj;
      })
    );
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/** POST /api/tweets/:tweetId/comments */
router.post(
  "/tweets/:tweetId/comments",
  requireAuthUser,
  requireActiveUser,
  async (req, res) => {
    try {
      const { tweetId } = req.params;
      if (!isValidObjectId(tweetId)) {
        return res.status(400).json({ error: "Invalid tweet ID" });
      }

      const content =
        typeof req.body.content === "string" ? req.body.content.trim() : "";
      if (!content) {
        return res.status(400).json({ error: "Comment cannot be empty" });
      }
      if (content.length > 280) {
        return res
          .status(400)
          .json({ error: "Comment cannot exceed 280 characters" });
      }

      const tweet = await Tweet.findById(tweetId);
      if (!tweet) {
        return res.status(404).json({ error: "Tweet not found" });
      }

      const comment = await Comment.create({
        tweetId,
        author: req.currentUser._id,
        content,
      });

      const updatedTweet = await Tweet.findByIdAndUpdate(
        tweetId,
        { $inc: { comments: 1 } },
        { new: true }
      );

      await comment.populate("author", AUTHOR_POPULATE_FIELDS);

      await createNotification({
        recipient: tweet.author,
        sender: req.currentUser._id,
        type: "comment",
        tweet: tweet._id,
        comment: comment._id,
      });

      const commentObj = comment.toObject();
      if (commentObj.author) commentObj.author = serializeAuthor(commentObj.author);

      return res.status(201).json({
        comment: commentObj,
        commentsCount: updatedTweet?.comments ?? 1,
      });
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  }
);

/* ============================================================================
   5. NOTIFICATIONS
   ============================================================================ */

/** GET /api/notifications */
router.get("/notifications", requireAuthUser, async (req, res) => {
  try {
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ recipient: req.currentUser._id })
        .sort({ createdAt: -1 })
        .limit(50)
        .populate("sender", AUTHOR_POPULATE_FIELDS)
        .populate("tweet", "_id content")
        .populate("comment", "_id content"),
      Notification.countDocuments({
        recipient: req.currentUser._id,
        read: false,
      }),
    ]);

    const formatted = notifications.map((n) => {
      const obj = n.toObject();
      if (obj.sender) obj.sender = serializeAuthor(obj.sender);
      return obj;
    });

    return res.json({ notifications: formatted, unreadCount });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/** GET /api/notifications/unread-count */
router.get("/notifications/unread-count", requireAuthUser, async (req, res) => {
  try {
    const unreadCount = await Notification.countDocuments({
      recipient: req.currentUser._id,
      read: false,
    });
    return res.json({ unreadCount });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/** PATCH /api/notifications/read-all */
router.patch("/notifications/read-all", requireAuthUser, async (req, res) => {
  try {
    await Notification.updateMany(
      { recipient: req.currentUser._id, read: false },
      { $set: { read: true } }
    );
    return res.json({ unreadCount: 0 });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/** PATCH /api/notifications/:id/read */
router.patch("/notifications/:id/read", requireAuthUser, async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid notification ID" });
    }

    const notification = await Notification.findById(id);
    if (!notification) {
      return res.status(404).json({ error: "Notification not found" });
    }

    if (String(notification.recipient) !== String(req.currentUser._id)) {
      return res
        .status(403)
        .json({ error: "Cannot modify another user's notification" });
    }

    notification.read = true;
    await notification.save();

    const unreadCount = await Notification.countDocuments({
      recipient: req.currentUser._id,
      read: false,
    });

    return res.json({ notification, unreadCount });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

export default router;
