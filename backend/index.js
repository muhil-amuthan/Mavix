import "dotenv/config";

import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import crypto from "crypto";

import languageRoutes from "./routes/languageRoutes.js";
import tweetRoutes from "./routes/tweetRoutes.js";
import otpRoutes from "./routes/otp.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import subscriptionRoutes from "./routes/subscriptionRoutes.js";

import authRoutes from "./routes/authRoutes.js";
import socialRoutes, { serializeTweetDoc } from "./routes/socialRoutes.js";
import mediaRoutes from "./routes/mediaRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import verifyFirebaseToken from "./middlewares/verifyFirebaseToken.js";
import requireAuthUser, {
  optionalAuthUser,
  requireActiveUser,
} from "./middlewares/requireAuthUser.js";
import { createNotification } from "./utils/createNotification.js";
import { isCloudinaryConfigured } from "./config/cloudinary.js";
import { isMailerConfigured } from "./config/mailer.js";
import { isRazorpayConfigured, isTestModeKey } from "./config/razorpay.js";
import { razorpayWebhookController } from "./controllers/paymentController.js";
import { sendWelcomeSecurityEmail } from "./services/emailService.js";
import { isOwnedPublicId } from "./services/mediaService.js";
import { getPlanMonthlyLimit } from "./services/planService.js";
import {
  ensureConfiguredGoldMembership,
  syncConfiguredGoldMembers,
} from "./services/goldMemberService.js";
import {
  formatSafeUser,
  isProfileComplete,
} from "./utils/userSerializer.js";
import {
  MAX_TWEET_LENGTH,
  validateUsername,
  validateAndNormalizePhone,
  validateInterests,
} from "./utils/validation.js";

import User from "./modals/user.js";
import Tweet from "./modals/Tweet.js";

import "./utils/subscriptionExpiryJob.js";

const app = express();

/* ---------------- WEBHOOK (RAW BODY REQUIRED BEFORE express.json) ---------------- */

app.post(
  "/api/payment/webhook",
  express.raw({ type: "application/json" }),
  razorpayWebhookController
);

/* ---------------- MIDDLEWARE ---------------- */

app.use(express.json());

/* ---------------- CORS ---------------- */

const extraOrigins = String(process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const allowedOrigins = [
  "http://localhost:3000",
  "http://localhost:3001",
  ...extraOrigins,
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);

      if (
        allowedOrigins.includes(origin) ||
        origin.endsWith(".vercel.app")
      ) {
        return callback(null, true);
      }

      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true
  })
);
app.set("trust proxy", 1);
/* ---------------- ROUTES ---------------- */

app.use("/api/language", languageRoutes);
app.use("/api/tweet", tweetRoutes);
app.use("/otp", otpRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/payment", paymentRoutes);
app.use("/api/subscription", subscriptionRoutes);
app.use("/api/media", mediaRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api", socialRoutes);

/* ---------------- KEYWORDS ---------------- */

const KEYWORDS = ["cricket", "science"];

/* ---------------- HEALTH ---------------- */

app.get("/", (req, res) => {
  res.json({ message: "Backend running successfully" });
});

app.get("/health", (req, res) => {
  res.status(200).json({ status: "OK" });
});
/* ---------------- DB CONNECTION ---------------- */

const PORT = process.env.PORT || 5001;
const MONGO_URI = process.env.MONGO_URI;

if (!MONGO_URI) {
  console.error("❌ MONGO_URI missing in .env file");
  process.exit(1);
}

if (!process.env.FIREBASE_PROJECT_ID) {
  console.error("❌ FIREBASE_PROJECT_ID missing in .env file");
  process.exit(1);
}

if (isCloudinaryConfigured()) {
  console.log("✅ Cloudinary media service configured");
} else {
  console.warn("⚠️ Cloudinary credentials missing or placeholder in backend/.env");
}

if (isMailerConfigured()) {
  console.log("✅ Gmail SMTP email service configured");
} else {
  console.warn("⚠️ Gmail SMTP credentials (EMAIL_USER / EMAIL_PASS) missing in backend/.env");
}

if (isRazorpayConfigured()) {
  console.log(
    `✅ Razorpay configured (${isTestModeKey() ? "TEST MODE" : "NON-TEST KEY"})`
  );
} else {
  console.warn("⚠️ Razorpay credentials missing in backend/.env");
}

mongoose.connect(MONGO_URI)
  .then(async () => {
    console.log("✅ MongoDB connected");

    try {
      const synced = await syncConfiguredGoldMembers();
      if (synced.length > 0) {
        console.log(`👑 Synced configured Gold members (${synced.length})`);
      }
    } catch (syncErr) {
      console.error("⚠️ Gold member startup sync warning:", syncErr.message);
    }

    app.listen(PORT, () => {
      console.log(`🚀 Server running on port ${PORT}`);
    });

  })
  .catch((err) => {
    console.error("❌ MongoDB connection error:", err.message);
    process.exit(1);
  });


function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* ---------------- USER ROUTES ---------------- */

app.post("/register", verifyFirebaseToken, async (req, res) => {
  try {
    const { uid, email, name, picture, provider } = req.firebaseUser;

    if (!email) {
      return res.status(400).json({ error: "Verified Firebase account must have an email" });
    }

    // Prevent duplicate users by Firebase UID or email
    const existingUser = await User.findOne({
      $or: [{ firebaseUid: uid }, { email }],
    }).select("-password");

    if (existingUser) {
      return res.status(409).json({
        error: "User already registered",
        code: "USER_EXISTS",
      });
    }

    const isGoogleProvider = provider === "google.com";
    let username = "";
    let phone = "";
    let interests = [];
    let onboardingCompleted = false;

    if (isGoogleProvider) {
      const baseCandidate =
        typeof req.body.username === "string" && req.body.username.trim()
          ? req.body.username.trim().replace(/^@+/, "").toLowerCase().replace(/[^a-z0-9_]/g, "")
          : email.split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "");

      let candidate = baseCandidate.slice(0, 14);
      if (candidate.length < 3) candidate = `mavix_${uid.slice(0, 6).toLowerCase()}`;

      const taken = await User.findOne({
        username: new RegExp(`^${escapeRegex(candidate)}$`, "i"),
      }).select("_id");

      username = taken
        ? `${candidate.slice(0, 12)}_${uid.slice(0, 5).toLowerCase()}`
        : candidate;

      const maybePhone = req.body.phone ? validateAndNormalizePhone(req.body.phone) : null;
      const maybeInterests = req.body.interests
        ? validateInterests(req.body.interests, { minRequired: 2 })
        : null;
      if (maybePhone?.valid && maybeInterests?.valid) {
        phone = maybePhone.normalized;
        interests = maybeInterests.interests;
        onboardingCompleted = true;
      }
    } else {
      const uCheck = validateUsername(req.body.username || email.split("@")[0]);
      if (!uCheck.valid) {
        return res.status(400).json({ error: uCheck.error });
      }
      username = uCheck.normalized;

      const usernameTaken = await User.findOne({
        username: new RegExp(`^${escapeRegex(username)}$`, "i"),
      }).select("_id");
      if (usernameTaken) {
        return res.status(409).json({
          error: "Username is already taken",
          code: "USERNAME_EXISTS",
        });
      }

      const phoneCheck = validateAndNormalizePhone(req.body.phone);
      if (!phoneCheck.valid) {
        return res.status(400).json({ error: phoneCheck.error });
      }
      phone = phoneCheck.normalized;

      const interestsCheck = validateInterests(req.body.interests, {
        minRequired: 2,
      });
      if (!interestsCheck.valid) {
        return res.status(400).json({ error: interestsCheck.error });
      }
      interests = interestsCheck.interests;
      onboardingCompleted = true;
    }

    const displayName =
      typeof req.body.displayName === "string" && req.body.displayName.trim()
        ? req.body.displayName.trim()
        : name || username;

    const avatar =
      typeof req.body.avatar === "string" && req.body.avatar.trim()
        ? req.body.avatar.trim()
        : picture || "https://images.pexels.com/photos/1139743/pexels-photo-1139743.jpeg";

    // Generate a random hashed password to satisfy UserSchema without storing plaintext
    const randomSecret = crypto.randomBytes(32).toString("hex");
    const hashedPassword = await bcrypt.hash(randomSecret, 10);

    const user = new User({
      firebaseUid: uid,
      username,
      displayName,
      avatar,
      email,
      phone,
      phoneVerified: false, // Never mark verified until OTP succeeds
      interests,
      onboardingCompleted,
      role: "user",
      isVerified: false,
      verifiedBadge: "none",
      accountStatus: "active",
      password: hashedPassword,
      bio: typeof req.body.bio === "string" ? req.body.bio.slice(0, 160) : "",
      location: typeof req.body.location === "string" ? req.body.location : "",
      website: typeof req.body.website === "string" ? req.body.website : "",
      joinedDate: req.body.joinedDate ? new Date(req.body.joinedDate) : new Date(),
      notificationsEnabled:
        typeof req.body.notificationsEnabled === "boolean"
          ? req.body.notificationsEnabled
          : true,
    });

    await user.save();
    await ensureConfiguredGoldMembership(user);

    if (isMailerConfigured()) {
      sendWelcomeSecurityEmail({
        to: email,
        displayName,
        username,
      }).catch((mailErr) => {
        console.error("Welcome email warning:", mailErr.message);
      });
    }

    const safeUser = await User.findById(user._id).select("-password");
    return res.status(201).json(formatSafeUser(safeUser));
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        error: "User with this email, UID, or username already exists",
      });
    }
    if (error?.name === "ValidationError") {
      return res.status(400).json({ error: error.message });
    }
    return res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/auth/google-sync
 * Finds existing MongoDB account by verified Firebase UID/email (linking UID if missing)
 * or creates a new Google user with onboardingCompleted: false. Never duplicates email.
 */
app.post("/api/auth/google-sync", verifyFirebaseToken, async (req, res) => {
  try {
    const { uid, email, name, picture } = req.firebaseUser;
    if (!email) {
      return res.status(400).json({ error: "Verified Google account must have an email" });
    }

    let existing = await User.findOne({
      $or: [{ firebaseUid: uid }, { email }],
    }).select("-password");

    if (existing) {
      if (!existing.firebaseUid) {
        existing.firebaseUid = uid;
        await existing.save();
      }
      await ensureConfiguredGoldMembership(existing);
      return res.status(200).json(formatSafeUser(existing));
    }

    let base = email
      .split("@")[0]
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "")
      .slice(0, 14);
    if (base.length < 3) base = `mavix_${uid.slice(0, 6).toLowerCase()}`;

    const taken = await User.findOne({
      username: new RegExp(`^${escapeRegex(base)}$`, "i"),
    }).select("_id");
    const username = taken
      ? `${base.slice(0, 12)}_${uid.slice(0, 5).toLowerCase()}`
      : base;

    const randomSecret = crypto.randomBytes(32).toString("hex");
    const hashedPassword = await bcrypt.hash(randomSecret, 10);

    const newUser = await User.create({
      firebaseUid: uid,
      username,
      displayName: name || username,
      avatar:
        picture ||
        "https://images.pexels.com/photos/1139743/pexels-photo-1139743.jpeg",
      email,
      phone: "",
      phoneVerified: false,
      interests: [],
      onboardingCompleted: false,
      role: "user",
      isVerified: false,
      verifiedBadge: "none",
      accountStatus: "active",
      password: hashedPassword,
    });

    await ensureConfiguredGoldMembership(newUser);
    const safe = await User.findById(newUser._id).select("-password");
    return res.status(201).json(formatSafeUser(safe));
  } catch (error) {
    if (error?.code === 11000) {
      const recovered = await User.findOne({
        email: req.firebaseUser.email,
      }).select("-password");
      if (recovered) {
        await ensureConfiguredGoldMembership(recovered);
        return res.status(200).json(formatSafeUser(recovered));
      }
    }
    return res.status(500).json({ error: error.message });
  }
});

app.get("/loggedinuser", verifyFirebaseToken, async (req, res) => {
  try {
    const { uid, email } = req.firebaseUser;
    const query = email
      ? { $or: [{ firebaseUid: uid }, { email }] }
      : { firebaseUid: uid };

    const user = await User.findOne(query).select("-password");

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    if (!user.firebaseUid && uid) {
      user.firebaseUid = uid;
      await user.save();
    }

    await ensureConfiguredGoldMembership(user);
    res.status(200).json(formatSafeUser(user));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

const PRIVILEGED_PROFILE_FIELDS = [
  "subscription",
  "subscriptionExpiry",
  "tweetsThisMonth",
  "role",
  "isAdmin",
  "isVerified",
  "verifiedBadge",
  "accountStatus",
  "firebaseUid",
  "email",
  "phoneVerified",
  "onboardingCompleted",
];

async function handleSelfProfileUpdate(req, res) {
  try {
    for (const forbidden of PRIVILEGED_PROFILE_FIELDS) {
      if (req.body?.[forbidden] !== undefined) {
        return res.status(403).json({
          error: `You are not permitted to modify '${forbidden}' directly`,
        });
      }
    }

    const updates = {};
    const stringFields = ["displayName", "bio", "location", "website", "avatar"];
    for (const key of stringFields) {
      if (req.body[key] !== undefined) {
        if (typeof req.body[key] !== "string") {
          return res.status(400).json({ error: `${key} must be a string` });
        }
        updates[key] =
          key === "bio" ? req.body[key].trim().slice(0, 160) : req.body[key].trim();
      }
    }

    if (updates.displayName !== undefined && updates.displayName.length < 2) {
      return res
        .status(400)
        .json({ error: "Full name must be at least 2 characters" });
    }

    if (req.body.username !== undefined) {
      const uCheck = validateUsername(req.body.username);
      if (!uCheck.valid) {
        return res.status(400).json({ error: uCheck.error });
      }
      const conflict = await User.findOne({
        username: new RegExp(`^${escapeRegex(uCheck.normalized)}$`, "i"),
        _id: { $ne: req.currentUser._id },
      }).select("_id");
      if (conflict) {
        return res.status(409).json({ error: "Username is already taken" });
      }
      updates.username = uCheck.normalized;
    }

    if (req.body.phone !== undefined) {
      const phoneCheck = validateAndNormalizePhone(req.body.phone);
      if (!phoneCheck.valid) {
        return res.status(400).json({ error: phoneCheck.error });
      }
      updates.phone = phoneCheck.normalized;
      if (phoneCheck.normalized !== req.currentUser.phone) {
        updates.phoneVerified = false;
      }
    }

    if (req.body.interests !== undefined) {
      const iCheck = validateInterests(req.body.interests, { minRequired: 2 });
      if (!iCheck.valid) {
        return res.status(400).json({ error: iCheck.error });
      }
      updates.interests = iCheck.interests;
    }

    if (req.body.notificationsEnabled !== undefined) {
      updates.notificationsEnabled = Boolean(req.body.notificationsEnabled);
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.currentUser._id,
      { $set: updates },
      { new: true, runValidators: true }
    ).select("-password");

    if (!updatedUser) {
      return res.status(404).json({ error: "User not found" });
    }

    return res.status(200).json(formatSafeUser(updatedUser));
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ error: "Username is already taken" });
    }
    return res.status(400).send({ error: error.message });
  }
}

app.patch("/api/users/me", requireAuthUser, requireActiveUser, handleSelfProfileUpdate);

app.patch("/userupdate/:email", requireAuthUser, requireActiveUser, async (req, res) => {
  const email = String(req.params.email).trim().toLowerCase();
  if (req.currentUser.email !== email) {
    return res
      .status(403)
      .json({ error: "You can only update your own profile" });
  }
  return handleSelfProfileUpdate(req, res);
});

app.patch("/user/notifications/:email", requireAuthUser, async (req, res) => {
  try {
    const { enabled } = req.body;
    const email = String(req.params.email).trim().toLowerCase();

    if (req.currentUser.email !== email) {
      return res
        .status(403)
        .json({ error: "You can only update your own notification settings" });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.currentUser._id,
      { notificationsEnabled: Boolean(enabled) },
      { new: true }
    ).select("-password");

    if (!updatedUser) {
      return res.status(404).json({ error: "User not found" });
    }

    res.status(200).json(updatedUser);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

/* ---------------- TWEET ROUTES ---------------- */

const TWEET_AUTHOR_FIELDS =
  "_id username displayName avatar isVerified verifiedBadge subscription subscriptionExpiry interests";

app.post("/post", requireAuthUser, requireActiveUser, async (req, res) => {
  try {
    const user = await User.findById(req.currentUser._id);

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    if (!isProfileComplete(user)) {
      return res.status(403).json({
        error: "Complete your profile (phone number and at least 2 interests) before posting",
      });
    }

    const content =
      typeof req.body.content === "string" ? req.body.content.trim() : "";
    if (!content) {
      return res.status(400).json({ error: "Tweet content is required" });
    }
    if (content.length > MAX_TWEET_LENGTH) {
      return res
        .status(400)
        .json({ error: `Tweet content cannot exceed ${MAX_TWEET_LENGTH} characters` });
    }

    let activeTier = (user.subscription || "free").toLowerCase();
    if (
      activeTier !== "free" &&
      user.subscriptionExpiry &&
      new Date(user.subscriptionExpiry) < new Date()
    ) {
      activeTier = "free";
      user.subscription = "free";
      if (user.verifiedBadge === "gold" && !user.isVerified) {
        user.verifiedBadge = "none";
      }
      await user.save();
    }

    const monthlyLimit = await getPlanMonthlyLimit(activeTier);
    if (monthlyLimit !== -1 && user.tweetsThisMonth >= monthlyLimit) {
      return res.status(403).json({
        message: `${activeTier.toUpperCase()} plan allows ${monthlyLimit} tweet${monthlyLimit === 1 ? "" : "s"} per month. Upgrade to Mavix Premium.`,
      });
    }

    const isAudioTweet = Boolean(req.body.isAudioTweet || req.body.audioUrl || req.body.audioPublicId);
    let audioPublicId = null;
    if (isAudioTweet) {
      const audioDuration = Number(req.body.audioDuration);
      const validAudio =
        typeof req.body.audioUrl === "string" &&
        req.body.audioUrl.startsWith("https://") &&
        typeof req.body.audioPublicId === "string" &&
        isOwnedPublicId(req.body.audioPublicId, user._id) &&
        Number.isFinite(audioDuration) &&
        audioDuration > 0 &&
        audioDuration <= 300;
      if (!validAudio) {
        return res.status(400).json({ error: "A valid uploaded audio file (up to 5 minutes) is required." });
      }
      const otpVerifiedUser = await User.findOneAndUpdate(
        { _id: user._id, audioOtpVerifiedUntil: { $gt: new Date() } },
        { $unset: { audioOtpVerifiedUntil: 1 } },
        { new: true }
      ).select("_id");
      if (!otpVerifiedUser) {
        return res.status(403).json({ error: "Verify the email OTP before posting an audio tweet." });
      }
      audioPublicId = req.body.audioPublicId;
    }

    const hasKeyword = KEYWORDS.some((k) => content.toLowerCase().includes(k));

    const imagePublicId =
      typeof req.body.imagePublicId === "string" &&
      isOwnedPublicId(req.body.imagePublicId, user._id)
        ? req.body.imagePublicId
        : null;
    const tweet = new Tweet({
      author: user._id,
      content,
      image: req.body.image || null,
      imagePublicId,
      audioUrl: req.body.audioUrl || null,
      audioPublicId,
      audioDuration: req.body.audioDuration || null,
      isAudioTweet,
      hasKeyword,
    });

    await tweet.save();

    user.tweetsThisMonth += 1;
    await user.save();

    await tweet.populate("author", TWEET_AUTHOR_FIELDS);
    res.status(201).send(serializeTweetDoc(tweet));
  } catch (error) {
    res.status(400).send({ error: error.message });
  }
});

app.get("/post", optionalAuthUser, async (req, res) => {
  try {
    const { feed } = req.query;
    let filter = {};

    if (feed === "following") {
      if (!req.currentUser) {
        return res.status(401).json({ error: "Authentication required for Following feed" });
      }
      const followingIds = req.currentUser.following || [];
      filter = { author: { $in: followingIds } };
    } else if (feed === "interests") {
      if (!req.currentUser) {
        return res.status(401).json({ error: "Authentication required for Interests feed" });
      }
      const myInterests = req.currentUser.interests || [];
      if (myInterests.length === 0) {
        return res.status(200).send([]);
      }
      const matchingUsers = await User.find({
        interests: { $in: myInterests },
        accountStatus: { $ne: "suspended" },
      }).select("_id");
      const matchingIds = matchingUsers.map((u) => u._id);
      const interestRegexes = myInterests.map(
        (i) => new RegExp(escapeRegex(i.split(" ")[0]), "i")
      );
      filter = {
        $or: [
          { author: { $in: matchingIds } },
          ...(interestRegexes.length > 0 ? [{ content: { $in: interestRegexes } }] : []),
        ],
      };
    }

    const tweets = await Tweet.find(filter)
      .sort({ createdAt: -1 })
      .populate("author", TWEET_AUTHOR_FIELDS);

    res.status(200).send(tweets.map(serializeTweetDoc));
  } catch (error) {
    res.status(400).send({ error: error.message });
  }
});

app.post("/like/:tweetid", requireAuthUser, requireActiveUser, async (req, res) => {
  try {
    const userId = req.currentUser._id;

    const tweet = await Tweet.findById(req.params.tweetid);

    if (!tweet) {
      return res.status(404).json({ error: "Tweet not found" });
    }

    const alreadyLiked = tweet.likedBy.some(
      (id) => String(id) === String(userId)
    );

    if (alreadyLiked) {
      tweet.likedBy = tweet.likedBy.filter(
        (id) => String(id) !== String(userId)
      );
      tweet.likes = Math.max(0, tweet.likes - 1);
      await tweet.save();
    } else {
      tweet.likes += 1;
      tweet.likedBy.push(userId);
      await tweet.save();

      await createNotification({
        recipient: tweet.author,
        sender: userId,
        type: "like",
        tweet: tweet._id,
      });
    }

    await tweet.populate("author", TWEET_AUTHOR_FIELDS);
    res.send(serializeTweetDoc(tweet));
  } catch (error) {
    res.status(400).send({ error: error.message });
  }
});

app.post("/retweet/:tweetid", requireAuthUser, requireActiveUser, async (req, res) => {
  try {
    const userId = req.currentUser._id;

    const tweet = await Tweet.findById(req.params.tweetid);

    if (!tweet) {
      return res.status(404).json({ error: "Tweet not found" });
    }

    const alreadyRetweeted = tweet.retweetedBy.some(
      (id) => String(id) === String(userId)
    );

    if (alreadyRetweeted) {
      tweet.retweetedBy = tweet.retweetedBy.filter(
        (id) => String(id) !== String(userId)
      );
      tweet.retweets = Math.max(0, tweet.retweets - 1);
      await tweet.save();
    } else {
      tweet.retweets += 1;
      tweet.retweetedBy.push(userId);
      await tweet.save();

      await createNotification({
        recipient: tweet.author,
        sender: userId,
        type: "retweet",
        tweet: tweet._id,
      });
    }

    await tweet.populate("author", TWEET_AUTHOR_FIELDS);
    res.send(serializeTweetDoc(tweet));
  } catch (error) {
    res.status(400).send({ error: error.message });
  }
});
