import express from "express";
import mongoose from "mongoose";
import User from "../modals/user.js";
import Tweet from "../modals/Tweet.js";
import Comment from "../modals/Comment.js";
import Notification from "../modals/Notification.js";
import requireAuthUser, { optionalAuthUser } from "../middlewares/requireAuthUser.js";
import { createNotification } from "../utils/createNotification.js";
import { deleteMediaAsset, isOwnedPublicId } from "../services/mediaService.js";

const router = express.Router();

const PUBLIC_USER_FIELDS =
  "_id username displayName avatar bio location website joinedDate followers following";

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

/* ============================================================================
   1. FOLLOW / UNFOLLOW & USER PROFILES
   ============================================================================ */

/** GET /api/users/suggestions — list users to follow (excluding current user) */
router.get("/users/suggestions", requireAuthUser, async (req, res) => {
  try {
    const users = await User.find({ _id: { $ne: req.currentUser._id } })
      .select(PUBLIC_USER_FIELDS)
      .sort({ createdAt: -1 })
      .limit(10);

    const followingSet = new Set(
      (req.currentUser.following || []).map((id) => String(id))
    );

    const formatted = users.map((u) => ({
      ...u.toObject(),
      followersCount: u.followers?.length || 0,
      followingCount: u.following?.length || 0,
      isFollowing: followingSet.has(String(u._id)),
    }));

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
      : { username: identifier };

    const target = await User.findOne(query).select(PUBLIC_USER_FIELDS);
    if (!target) {
      return res.status(404).json({ error: "User not found" });
    }

    const isFollowing = req.currentUser
      ? (target.followers || []).some(
          (id) => String(id) === String(req.currentUser._id)
        )
      : false;

    return res.json({
      ...target.toObject(),
      followersCount: target.followers?.length || 0,
      followingCount: target.following?.length || 0,
      isFollowing,
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/** POST /api/users/:id/follow */
router.post("/users/:id/follow", requireAuthUser, async (req, res) => {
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
      targetUser: updatedTarget,
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/** POST /api/users/:id/unfollow */
router.post("/users/:id/unfollow", requireAuthUser, async (req, res) => {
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
      targetUser: updatedTarget,
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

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
        $or: [{ username: regex }, { displayName: regex }],
      })
        .select(PUBLIC_USER_FIELDS)
        .limit(20),
      Tweet.find({ content: regex })
        .sort({ createdAt: -1 })
        .limit(30)
        .populate("author", "-password"),
    ]);

    const formattedUsers = users.map((u) => ({
      ...u.toObject(),
      followersCount: u.followers?.length || 0,
      followingCount: u.following?.length || 0,
      isFollowing: followingSet.has(String(u._id)),
    }));

    return res.json({ users: formattedUsers, tweets });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/* ============================================================================
   3. EDIT & DELETE TWEETS (OWNER-ONLY)
   ============================================================================ */

/** PATCH /api/tweets/:tweetId */
router.patch("/tweets/:tweetId", requireAuthUser, async (req, res) => {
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
    if (content.length > 200) {
      return res
        .status(400)
        .json({ error: "Tweet content cannot exceed 200 characters" });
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
    await tweet.populate("author", "-password");

    return res.json(tweet);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/** DELETE /api/tweets/:tweetId */
router.delete("/tweets/:tweetId", requireAuthUser, async (req, res) => {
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
      await User.findByIdAndUpdate(req.currentUser._id, {
        $inc: { tweetsThisMonth: -1 },
      });
    }

    return res.json({ deleted: true, tweetId });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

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
      .populate("author", "_id username displayName avatar");

    return res.json(comments);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/** POST /api/tweets/:tweetId/comments */
router.post("/tweets/:tweetId/comments", requireAuthUser, async (req, res) => {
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

    await comment.populate("author", "_id username displayName avatar");

    await createNotification({
      recipient: tweet.author,
      sender: req.currentUser._id,
      type: "comment",
      tweet: tweet._id,
      comment: comment._id,
    });

    return res.status(201).json({
      comment,
      commentsCount: updatedTweet?.comments ?? 1,
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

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
        .populate("sender", "_id username displayName avatar")
        .populate("tweet", "_id content")
        .populate("comment", "_id content"),
      Notification.countDocuments({
        recipient: req.currentUser._id,
        read: false,
      }),
    ]);

    return res.json({ notifications, unreadCount });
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
