import Tweet from "../modals/Tweet.js";
import User from "../modals/user.js";
import Subscription from "../modals/Subscription.js";
import MediaUpload from "../modals/MediaUpload.js";
import { getPlanMonthlyLimit } from "./planService.js";
import { verifyScopedVerificationToken } from "./otpService.js";
import { isOwnedPublicId } from "./mediaService.js";
import { isProfileComplete } from "../utils/userSerializer.js";
import { MAX_TWEET_LENGTH } from "../utils/validation.js";
import { getWindowMetadata, isWithinAudioUploadWindow } from "../utils/istTime.js";
import { broadcastNewTweet } from "../config/socket.js";
import { serializeTweetDoc } from "../routes/socialRoutes.js";

const KEYWORDS = ["cricket", "science"];

export const TWEET_AUTHOR_FIELDS =
  "_id username displayName avatar isVerified verifiedBadge subscription subscriptionExpiry interests";

function computeNextQuotaReset(from = new Date()) {
  return new Date(from.getTime() + 30 * 24 * 60 * 60 * 1000);
}

/**
 * Ensures user's subscription tier, expiry, and monthly tweet quota window are up-to-date.
 */
async function syncUserQuotaWindow(user) {
  const now = new Date();
  let dirty = false;
  let activeTier = (user.subscription || "free").toLowerCase();

  if (
    activeTier !== "free" &&
    user.subscriptionExpiry &&
    new Date(user.subscriptionExpiry) < now
  ) {
    activeTier = "free";
    user.subscription = "free";
    user.tweetsThisMonth = 0;
    user.tweetQuotaResetAt = computeNextQuotaReset(now);
    if (user.verifiedBadge === "gold" && !user.isVerified) {
      user.verifiedBadge = "none";
    }
    dirty = true;
  } else if (!user.tweetQuotaResetAt) {
    user.tweetQuotaResetAt = computeNextQuotaReset(now);
    dirty = true;
  } else if (new Date(user.tweetQuotaResetAt) <= now) {
    user.tweetsThisMonth = 0;
    user.tweetQuotaResetAt = computeNextQuotaReset(now);
    dirty = true;
  }

  if (dirty) {
    await user.save();
  }

  return activeTier;
}

/**
 * Unified, concurrency-safe tweet creation enforcing:
 * - Complete onboarding profile
 * - Active subscription tier & atomic monthly tweet limit
 * - Audio tweet 2 PM–7 PM IST restriction & verified audio attachment token
 * - Case-insensitive cricket/science keyword detection
 * - Socket.IO real-time broadcast on creation
 */
export async function createAuthorizedTweet({ currentUser, body = {} }) {
  const user = await User.findById(currentUser._id);
  if (!user) {
    const err = new Error("User not found");
    err.statusCode = 404;
    throw err;
  }

  if (!isProfileComplete(user)) {
    const err = new Error(
      "Complete your profile (phone number and at least 2 interests) before posting"
    );
    err.statusCode = 403;
    throw err;
  }

  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (!content) {
    const err = new Error("Tweet content is required");
    err.statusCode = 400;
    throw err;
  }
  if (content.length > MAX_TWEET_LENGTH) {
    const err = new Error(
      `Tweet content cannot exceed ${MAX_TWEET_LENGTH} characters`
    );
    err.statusCode = 400;
    throw err;
  }

  const activeTier = await syncUserQuotaWindow(user);
  const monthlyLimit = await getPlanMonthlyLimit(activeTier);

  // Audio tweet validation (prevent bypassing mediaRoutes via direct /post calls)
  const wantsAudio = Boolean(
    body.isAudioTweet || body.audioUrl || body.audioPublicId || body.audioAttachmentToken
  );

  let verifiedAudio = null;
  if (wantsAudio) {
    if (!isWithinAudioUploadWindow(new Date())) {
      const err = new Error(
        "Audio tweets are allowed only between 2:00 PM and 7:00 PM IST."
      );
      err.statusCode = 403;
      err.code = "AUDIO_WINDOW_CLOSED";
      err.meta = getWindowMetadata("audio", new Date());
      throw err;
    }

    if (!body.audioAttachmentToken) {
      const err = new Error(
        "Verified audio upload attachment token is required. Upload audio after email OTP verification."
      );
      err.statusCode = 403;
      err.code = "AUDIO_VERIFICATION_REQUIRED";
      throw err;
    }

    const tokenPayload = verifyScopedVerificationToken(
      body.audioAttachmentToken,
      { userId: user._id, purpose: "audio-attachment" }
    );

    const mediaDoc = await MediaUpload.findOne({
      _id: tokenPayload.mediaUploadId,
      userId: user._id,
      publicId: tokenPayload.publicId,
      category: "audio",
      verifiedByOtp: true,
      consumedByTweetId: null,
    });

    if (!mediaDoc) {
      const err = new Error(
        "Audio upload record not found or already attached to another tweet"
      );
      err.statusCode = 400;
      throw err;
    }

    if (
      typeof mediaDoc.durationSeconds === "number" &&
      mediaDoc.durationSeconds > 300
    ) {
      const err = new Error("Audio exceeds maximum allowed duration of 5 minutes");
      err.statusCode = 400;
      throw err;
    }

    verifiedAudio = mediaDoc;
  }

  // Atomic quota check & increment to prevent concurrent race condition bypasses
  let incrementedUser = null;
  if (monthlyLimit === -1) {
    incrementedUser = await User.findByIdAndUpdate(
      user._id,
      { $inc: { tweetsThisMonth: 1 } },
      { new: true }
    );
  } else {
    incrementedUser = await User.findOneAndUpdate(
      { _id: user._id, tweetsThisMonth: { $lt: monthlyLimit } },
      { $inc: { tweetsThisMonth: 1 } },
      { new: true }
    );

    if (!incrementedUser) {
      const err = new Error(
        `${activeTier.toUpperCase()} plan allows ${monthlyLimit} tweet${
          monthlyLimit === 1 ? "" : "s"
        } per month. Upgrade your subscription plan to post more.`
      );
      err.statusCode = 403;
      err.code = "TWEET_LIMIT_REACHED";
      err.plan = activeTier.toUpperCase();
      err.limit = monthlyLimit;
      throw err;
    }
  }

  const imagePublicId =
    typeof body.imagePublicId === "string" &&
    isOwnedPublicId(body.imagePublicId, user._id)
      ? body.imagePublicId
      : null;

  const hasKeyword = KEYWORDS.some((k) => content.toLowerCase().includes(k));

  let tweet;
  try {
    tweet = await Tweet.create({
      author: user._id,
      content,
      image: body.image || null,
      imagePublicId,
      audioUrl: verifiedAudio ? verifiedAudio.url : null,
      audioPublicId: verifiedAudio ? verifiedAudio.publicId : null,
      audioDuration: verifiedAudio
        ? verifiedAudio.durationSeconds ??
          (Number.isFinite(Number(body.audioDuration))
            ? Math.min(300, Math.max(0, Number(body.audioDuration)))
            : null)
        : null,
      audioBytes: verifiedAudio ? verifiedAudio.bytes : null,
      audioFormat: verifiedAudio ? verifiedAudio.format : null,
      audioUploadedAt: verifiedAudio ? verifiedAudio.createdAt : null,
      isAudioTweet: Boolean(verifiedAudio),
      hasKeyword,
    });
  } catch (createErr) {
    // Roll back incremented quota counter if Tweet creation fails
    await User.updateOne(
      { _id: user._id, tweetsThisMonth: { $gt: 0 } },
      { $inc: { tweetsThisMonth: -1 } }
    ).catch(() => {});
    throw createErr;
  }

  if (verifiedAudio) {
    await MediaUpload.updateOne(
      { _id: verifiedAudio._id },
      { $set: { consumedByTweetId: tweet._id } }
    ).catch(() => {});
  }

  await Subscription.updateOne(
    { userId: user._id },
    { $set: { tweetsUsed: incrementedUser.tweetsThisMonth } }
  ).catch(() => {});

  await tweet.populate("author", TWEET_AUTHOR_FIELDS);
  const serialized = serializeTweetDoc(tweet);

  broadcastNewTweet(serialized);
  return serialized;
}
