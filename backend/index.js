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
import socialRoutes from "./routes/socialRoutes.js";
import mediaRoutes from "./routes/mediaRoutes.js";
import verifyFirebaseToken from "./middlewares/verifyFirebaseToken.js";
import requireAuthUser, { optionalAuthUser } from "./middlewares/requireAuthUser.js";
import { createNotification } from "./utils/createNotification.js";
import { isCloudinaryConfigured } from "./config/cloudinary.js";
import { isMailerConfigured } from "./config/mailer.js";
import { isRazorpayConfigured, isTestModeKey } from "./config/razorpay.js";
import { razorpayWebhookController } from "./controllers/paymentController.js";
import { sendWelcomeSecurityEmail } from "./services/emailService.js";
import { isOwnedPublicId } from "./services/mediaService.js";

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

const allowedOrigins = [
  "http://localhost:3000",
  "http://localhost:3001",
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
  .then(() => {
    console.log("✅ MongoDB connected");

    app.listen(PORT, () => {
      console.log(`🚀 Server running on port ${PORT}`);
    });

  })
  .catch((err) => {
    console.error("❌ MongoDB connection error:", err.message);
    process.exit(1);
  });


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

    const phone = typeof req.body.phone === "string" ? req.body.phone.trim() : "";
    const interests = Array.isArray(req.body.interests)
      ? [...new Set(req.body.interests.filter((item) => typeof item === "string").map((item) => item.trim()).filter(Boolean))]
      : [];

    if (provider !== "google.com") {
      if (!/^\+?[1-9]\d{7,14}$/.test(phone.replace(/[\s()-]/g, ""))) {
        return res.status(400).json({
          error: "A valid phone number with country code is required",
          code: "PHONE_REQUIRED",
        });
      }
      if (interests.length < 2 || interests.length > 12) {
        return res.status(400).json({
          error: "Choose between 2 and 12 interests",
          code: "INTERESTS_REQUIRED",
        });
      }
    }

    const rawUsername =
      typeof req.body.username === "string" && req.body.username.trim()
        ? req.body.username.trim()
        : email.split("@")[0];

    const normalizedUsername =
      provider === "google.com"
        ? rawUsername.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 20)
        : rawUsername;

    if (!/^[a-zA-Z0-9_]{3,20}$/.test(normalizedUsername)) {
      return res.status(400).json({
        error: "Username must be 3–20 characters using letters, numbers or underscores",
        code: "INVALID_USERNAME",
      });
    }

    let username = normalizedUsername;
    const usernameTaken = await User.findOne({ username });
    if (usernameTaken) {
      if (provider === "google.com") {
        username = `${username.slice(0, 14)}_${uid.slice(0, 5)}`;
      } else {
        return res.status(409).json({
          error: "Username is already taken",
          code: "USERNAME_EXISTS",
        });
      }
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
      interests,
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
    return res.status(201).json(safeUser);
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

app.get("/loggedinuser", async (req, res) => {
  try {
    const { email } = req.query;

    if (!email) {
      return res.status(400).json({ error: "Email required" });
    }

    const user = await User.findOne({
      email: String(email).trim().toLowerCase(),
    }).select("-password");

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    res.status(200).json(user);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.patch("/userupdate/:email", requireAuthUser, async (req, res) => {
  try {
    const email = String(req.params.email).trim().toLowerCase();

    if (req.currentUser.email !== email) {
      return res
        .status(403)
        .json({ error: "You can only update your own profile" });
    }

    const allowedFields = [
      "displayName",
      "phone",
      "interests",
      "bio",
      "location",
      "website",
      "avatar",
      "notificationsEnabled",
    ];
    const updates = {};
    if (req.body.phone !== undefined && (typeof req.body.phone !== "string" || !/^\+?[1-9]\d{7,14}$/.test(req.body.phone.replace(/[\s()-]/g, "")))) {
      return res.status(400).json({ error: "Enter a valid phone number with country code" });
    }
    if (req.body.interests !== undefined && (!Array.isArray(req.body.interests) || req.body.interests.length < 2 || req.body.interests.length > 12 || req.body.interests.some((item) => typeof item !== "string" || !item.trim()))) {
      return res.status(400).json({ error: "Choose between 2 and 12 interests" });
    }
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) {
        updates[key] = req.body[key];
      }
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.currentUser._id,
      { $set: updates },
      { new: true, runValidators: true }
    ).select("-password");

    if (!updatedUser) {
      return res.status(404).json({ error: "User not found" });
    }

    res.status(200).json(updatedUser);
  } catch (error) {
    res.status(400).send({ error: error.message });
  }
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

app.post("/post", requireAuthUser, async (req, res) => {
  try {
    const user = await User.findById(req.currentUser._id);

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const content =
      typeof req.body.content === "string" ? req.body.content.trim() : "";
    if (!content) {
      return res.status(400).json({ error: "Tweet content is required" });
    }
    if (content.length > 200) {
      return res
        .status(400)
        .json({ error: "Tweet content cannot exceed 200 characters" });
    }

    const planLimits = {
      free: 1,
      bronze: 3,
      silver: 5,
      gold: -1,
    };

    let activeTier = (user.subscription || "free").toLowerCase();
    if (
      activeTier !== "free" &&
      user.subscriptionExpiry &&
      new Date(user.subscriptionExpiry) < new Date()
    ) {
      activeTier = "free";
      user.subscription = "free";
    }

    const monthlyLimit = planLimits[activeTier] ?? 1;
    if (monthlyLimit !== -1 && user.tweetsThisMonth >= monthlyLimit) {
      return res.status(403).json({
        message: `${activeTier.toUpperCase()} plan allows ${monthlyLimit} tweet${monthlyLimit === 1 ? "" : "s"} per month. Upgrade to Mavix Premium.`,
      });
    }

    const hasKeyword = KEYWORDS.some((k) => content.toLowerCase().includes(k));

    const imagePublicId =
      typeof req.body.imagePublicId === "string" &&
      isOwnedPublicId(req.body.imagePublicId, user._id)
        ? req.body.imagePublicId
        : null;
    const audioPublicId =
      typeof req.body.audioPublicId === "string" &&
      isOwnedPublicId(req.body.audioPublicId, user._id)
        ? req.body.audioPublicId
        : null;

    const tweet = new Tweet({
      author: user._id,
      content,
      image: req.body.image || null,
      imagePublicId,
      audioUrl: req.body.audioUrl || null,
      audioPublicId,
      audioDuration: req.body.audioDuration || null,
      isAudioTweet: Boolean(req.body.isAudioTweet),
      hasKeyword,
    });

    await tweet.save();

    user.tweetsThisMonth += 1;
    await user.save();

    await tweet.populate("author", "-password");
    res.status(201).send(tweet);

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
    }

    const tweets = await Tweet.find(filter)
      .sort({ createdAt: -1 })
      .populate("author", "-password");

    res.status(200).send(tweets);
  } catch (error) {
    res.status(400).send({ error: error.message });
  }
});

app.post("/like/:tweetid", requireAuthUser, async (req, res) => {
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

    await tweet.populate("author", "-password");
    res.send(tweet);
  } catch (error) {
    res.status(400).send({ error: error.message });
  }
});

app.post("/retweet/:tweetid", requireAuthUser, async (req, res) => {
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

    await tweet.populate("author", "-password");
    res.send(tweet);
  } catch (error) {
    res.status(400).send({ error: error.message });
  }
});
