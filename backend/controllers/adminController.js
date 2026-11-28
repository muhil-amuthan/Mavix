import mongoose from "mongoose";
import User from "../modals/user.js";
import Tweet from "../modals/Tweet.js";
import Comment from "../modals/Comment.js";
import Notification from "../modals/Notification.js";
import Subscription from "../modals/Subscription.js";
import Transaction from "../modals/Transaction.js";
import Report from "../modals/Report.js";
import { formatSafeUser } from "../utils/userSerializer.js";
import {
  getAllPlans,
  getPlanMonthlyLimit,
  resolvePlanFromDb,
  updatePlanByKey,
} from "../services/planService.js";
import {
  getOrCreateSiteContent,
  updateSiteContent,
} from "../services/contentService.js";
import { deleteMediaAsset, isOwnedPublicId } from "../services/mediaService.js";

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

/* ============================================================================
   PLATFORM STATISTICS
   ============================================================================ */
export async function getAdminStats(req, res) {
  try {
    const [
      totalUsers,
      suspendedUsers,
      verifiedUsers,
      goldUsers,
      silverUsers,
      bronzeUsers,
      totalPosts,
      audioPosts,
      imagePosts,
      totalComments,
      openReports,
      capturedRevenueAgg,
    ] = await Promise.all([
      User.countDocuments({}),
      User.countDocuments({ accountStatus: "suspended" }),
      User.countDocuments({ isVerified: true }),
      User.countDocuments({ subscription: "gold" }),
      User.countDocuments({ subscription: "silver" }),
      User.countDocuments({ subscription: "bronze" }),
      Tweet.countDocuments({}),
      Tweet.countDocuments({ isAudioTweet: true }),
      Tweet.countDocuments({ image: { $nin: [null, ""] } }),
      Comment.countDocuments({}),
      Report.countDocuments({ status: "OPEN" }),
      Transaction.aggregate([
        { $match: { status: { $in: ["CAPTURED", "SUCCESS"] } } },
        {
          $group: {
            _id: null,
            totalInr: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const freeUsers = Math.max(0, totalUsers - goldUsers - silverUsers - bronzeUsers);
    const revenue = capturedRevenueAgg[0] || { totalInr: 0, count: 0 };

    return res.json({
      users: {
        total: totalUsers,
        active: Math.max(0, totalUsers - suspendedUsers),
        suspended: suspendedUsers,
        verified: verifiedUsers,
      },
      subscriptions: {
        free: freeUsers,
        bronze: bronzeUsers,
        silver: silverUsers,
        gold: goldUsers,
        capturedPaymentsCount: revenue.count,
        testRevenueInr: revenue.totalInr,
      },
      content: {
        totalPosts,
        audioPosts,
        imagePosts,
        totalComments,
        openReports,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

/* ============================================================================
   USERS, VERIFICATION BADGES, MEMBERSHIPS & ACCOUNT STATUS
   ============================================================================ */
export async function listAdminUsers(req, res) {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const status = typeof req.query.status === "string" ? req.query.status.trim() : "";
    const plan = typeof req.query.plan === "string" ? req.query.plan.trim().toLowerCase() : "";

    const filter = {};
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(escaped, "i");
      filter.$or = [{ username: regex }, { displayName: regex }, { email: regex }];
    }
    if (["active", "suspended", "deactivated"].includes(status)) {
      filter.accountStatus = status;
    }
    if (["free", "bronze", "silver", "gold"].includes(plan)) {
      filter.subscription = plan;
    }

    const users = await User.find(filter)
      .select("-password")
      .sort({ createdAt: -1 })
      .limit(100);

    return res.json(users.map(formatSafeUser));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

export async function updateUserVerification(req, res) {
  try {
    const { userId } = req.params;
    if (!isValidObjectId(userId)) {
      return res.status(400).json({ error: "Invalid user ID" });
    }

    const { isVerified, verifiedBadge } = req.body || {};
    if (typeof isVerified !== "boolean") {
      return res.status(400).json({ error: "isVerified (boolean) is required" });
    }

    const target = await User.findById(userId);
    if (!target) {
      return res.status(404).json({ error: "User not found" });
    }

    const allowedBadges = ["none", "blue", "gold", "admin"];
    let nextBadge = isVerified
      ? allowedBadges.includes(verifiedBadge) && verifiedBadge !== "none"
        ? verifiedBadge
        : "blue"
      : target.subscription === "gold"
      ? "gold"
      : "none";

    target.isVerified = isVerified;
    target.verifiedBadge = nextBadge;
    await target.save();

    return res.json(formatSafeUser(target));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

export async function updateUserMembership(req, res) {
  try {
    const { userId } = req.params;
    if (!isValidObjectId(userId)) {
      return res.status(400).json({ error: "Invalid user ID" });
    }

    const planKey = String(req.body?.plan || "").trim().toUpperCase();
    if (!["FREE", "BRONZE", "SILVER", "GOLD"].includes(planKey)) {
      return res.status(400).json({ error: "Plan must be FREE, BRONZE, SILVER, or GOLD" });
    }

    const target = await User.findById(userId);
    if (!target) {
      return res.status(404).json({ error: "User not found" });
    }

    if (planKey === "FREE") {
      target.subscription = "free";
      target.subscriptionExpiry = null;
      target.tweetsThisMonth = 0;
      if (target.verifiedBadge === "gold" && !target.isVerified) {
        target.verifiedBadge = "none";
      }
      await target.save();

      await Subscription.findOneAndUpdate(
        { userId },
        {
          $set: {
            plan: "FREE",
            tweetLimit: 1,
            tweetsUsed: 0,
            endDate: null,
            status: "ACTIVE",
          },
        },
        { upsert: true }
      );
    } else {
      const dbPlan = await resolvePlanFromDb(planKey);
      const durationDays = Number(req.body?.durationDays) || dbPlan?.durationDays || 30;
      const tweetLimit = dbPlan?.tweetLimit ?? (await getPlanMonthlyLimit(planKey));
      const startDate = new Date();
      const endDate = new Date(startDate.getTime() + durationDays * 24 * 60 * 60 * 1000);

      target.subscription = planKey.toLowerCase();
      target.subscriptionExpiry = endDate;
      target.tweetsThisMonth = 0;
      if (planKey === "GOLD" && target.verifiedBadge === "none") {
        target.verifiedBadge = "gold";
      } else if (planKey !== "GOLD" && target.verifiedBadge === "gold" && !target.isVerified) {
        target.verifiedBadge = "none";
      }
      await target.save();

      await Subscription.findOneAndUpdate(
        { userId },
        {
          $set: {
            userId,
            plan: planKey,
            tweetLimit,
            tweetsUsed: 0,
            startDate,
            endDate,
            status: "ACTIVE",
          },
        },
        { upsert: true }
      );
    }

    return res.json(formatSafeUser(target));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

export async function updateUserStatus(req, res) {
  try {
    const { userId } = req.params;
    if (!isValidObjectId(userId)) {
      return res.status(400).json({ error: "Invalid user ID" });
    }

    if (String(userId) === String(req.currentUser._id)) {
      return res.status(400).json({ error: "You cannot suspend your own admin account" });
    }

    const accountStatus = String(req.body?.accountStatus || "").trim();
    if (!["active", "suspended", "deactivated"].includes(accountStatus)) {
      return res.status(400).json({ error: "Invalid accountStatus" });
    }

    const updated = await User.findByIdAndUpdate(
      userId,
      { $set: { accountStatus } },
      { new: true }
    ).select("-password");

    if (!updated) {
      return res.status(404).json({ error: "User not found" });
    }

    return res.json(formatSafeUser(updated));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

export async function updateUserRole(req, res) {
  try {
    const { userId } = req.params;
    if (!isValidObjectId(userId)) {
      return res.status(400).json({ error: "Invalid user ID" });
    }

    const role = String(req.body?.role || "").trim();
    if (!["user", "admin"].includes(role)) {
      return res.status(400).json({ error: "Role must be user or admin" });
    }

    if (String(userId) === String(req.currentUser._id) && role !== "admin") {
      return res.status(400).json({ error: "You cannot demote your own admin role" });
    }

    const updated = await User.findByIdAndUpdate(
      userId,
      { $set: { role } },
      { new: true }
    ).select("-password");

    if (!updated) {
      return res.status(404).json({ error: "User not found" });
    }

    return res.json(formatSafeUser(updated));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

/* ============================================================================
   SUBSCRIPTION PLANS & WEBSITE CONTENT
   ============================================================================ */
export async function listAdminPlans(req, res) {
  try {
    const plans = await getAllPlans();
    return res.json(plans);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

export async function editAdminPlan(req, res) {
  try {
    const updated = await updatePlanByKey(
      req.params.key,
      req.body,
      req.currentUser._id
    );
    return res.json(updated);
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
}

export async function getAdminContent(req, res) {
  try {
    const content = await getOrCreateSiteContent();
    return res.json(content);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

export async function editAdminContent(req, res) {
  try {
    const content = await updateSiteContent(req.body, req.currentUser._id);
    return res.json(content);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

/* ============================================================================
   POSTS & REPORTED CONTENT MODERATION
   ============================================================================ */
export async function listAdminPosts(req, res) {
  try {
    const posts = await Tweet.find({})
      .sort({ createdAt: -1 })
      .limit(100)
      .populate("author", "_id username displayName avatar isVerified verifiedBadge subscription");

    return res.json(posts);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

export async function adminDeletePost(req, res) {
  try {
    const { tweetId } = req.params;
    if (!isValidObjectId(tweetId)) {
      return res.status(400).json({ error: "Invalid tweet ID" });
    }

    const tweet = await Tweet.findById(tweetId);
    if (!tweet) {
      return res.status(404).json({ error: "Post not found" });
    }

    const cleanupTasks = [
      Tweet.deleteOne({ _id: tweetId }),
      Comment.deleteMany({ tweetId }),
      Notification.deleteMany({ tweet: tweetId }),
      Report.updateMany(
        { tweetId, status: "OPEN" },
        {
          $set: {
            status: "RESOLVED",
            resolvedBy: req.currentUser._id,
            resolvedAt: new Date(),
            adminNotes: "Post removed by administrator",
          },
        }
      ),
    ];

    if (tweet.imagePublicId && isOwnedPublicId(tweet.imagePublicId, tweet.author)) {
      cleanupTasks.push(deleteMediaAsset(tweet.imagePublicId, "image"));
    }
    if (tweet.audioPublicId && isOwnedPublicId(tweet.audioPublicId, tweet.author)) {
      cleanupTasks.push(deleteMediaAsset(tweet.audioPublicId, "video"));
    }

    await Promise.all(cleanupTasks);
    return res.json({ deleted: true, tweetId });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

export async function listAdminReports(req, res) {
  try {
    const reports = await Report.find({})
      .sort({ createdAt: -1 })
      .limit(100)
      .populate("reporterId", "_id username displayName avatar")
      .populate({
        path: "tweetId",
        populate: {
          path: "author",
          select: "_id username displayName avatar isVerified verifiedBadge subscription",
        },
      });

    return res.json(reports);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

export async function resolveAdminReport(req, res) {
  try {
    const { reportId } = req.params;
    if (!isValidObjectId(reportId)) {
      return res.status(400).json({ error: "Invalid report ID" });
    }

    const { status, deletePost, adminNotes } = req.body || {};
    if (!["OPEN", "RESOLVED", "DISMISSED"].includes(status)) {
      return res.status(400).json({ error: "Status must be OPEN, RESOLVED, or DISMISSED" });
    }

    const report = await Report.findById(reportId);
    if (!report) {
      return res.status(404).json({ error: "Report not found" });
    }

    if (deletePost && report.tweetId) {
      const tweet = await Tweet.findById(report.tweetId);
      if (tweet) {
        const tasks = [
          Tweet.deleteOne({ _id: tweet._id }),
          Comment.deleteMany({ tweetId: tweet._id }),
          Notification.deleteMany({ tweet: tweet._id }),
        ];
        if (tweet.imagePublicId && isOwnedPublicId(tweet.imagePublicId, tweet.author)) {
          tasks.push(deleteMediaAsset(tweet.imagePublicId, "image"));
        }
        if (tweet.audioPublicId && isOwnedPublicId(tweet.audioPublicId, tweet.author)) {
          tasks.push(deleteMediaAsset(tweet.audioPublicId, "video"));
        }
        await Promise.all(tasks);
      }
    }

    report.status = status;
    report.resolvedBy = req.currentUser._id;
    report.resolvedAt = new Date();
    if (typeof adminNotes === "string") {
      report.adminNotes = adminNotes.trim().slice(0, 500);
    }
    await report.save();

    return res.json(report);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
