import User from "../modals/user.js";
import Subscription from "../modals/Subscription.js";
import { getPlanMonthlyLimit } from "./planService.js";

const ONE_YEAR_DAYS = 365;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Parses configured Gold member emails from GOLD_MEMBER_EMAILS (comma-separated).
 */
export function getConfiguredGoldEmails() {
  const raw = String(process.env.GOLD_MEMBER_EMAILS || "");
  const unique = new Set(
    raw
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
  return Array.from(unique);
}

/**
 * Returns true when an email is listed in GOLD_MEMBER_EMAILS.
 */
export function isConfiguredGoldEmail(email) {
  if (!email) return false;
  const normalized = String(email).trim().toLowerCase();
  return getConfiguredGoldEmails().includes(normalized);
}

/**
 * Ensures a user matching GOLD_MEMBER_EMAILS holds an active 1-year Gold
 * membership, verified checkmark, Gold crown badge, and synced Subscription doc.
 */
export async function ensureConfiguredGoldMembership(
  userDoc,
  { durationDays = ONE_YEAR_DAYS, minRemainingDays = 0 } = {}
) {
  if (!userDoc || !isConfiguredGoldEmail(userDoc.email)) {
    return userDoc;
  }

  const now = new Date();
  const minExpiryThreshold = new Date(
    now.getTime() + minRemainingDays * ONE_DAY_MS
  );
  const currentExpiry = userDoc.subscriptionExpiry
    ? new Date(userDoc.subscriptionExpiry)
    : null;

  const needsPlanUpgrade =
    String(userDoc.subscription || "").toLowerCase() !== "gold" ||
    !currentExpiry ||
    currentExpiry <= minExpiryThreshold;

  const needsVerificationUpgrade =
    !userDoc.isVerified ||
    (userDoc.verifiedBadge !== "gold" && userDoc.verifiedBadge !== "admin");

  const targetExpiry =
    currentExpiry && currentExpiry > minExpiryThreshold
      ? currentExpiry
      : new Date(now.getTime() + durationDays * ONE_DAY_MS);

  if (needsPlanUpgrade || needsVerificationUpgrade) {
    userDoc.subscription = "gold";
    userDoc.subscriptionExpiry = targetExpiry;
    userDoc.isVerified = true;
    if (userDoc.verifiedBadge !== "admin") {
      userDoc.verifiedBadge = "gold";
    }
    await userDoc.save();
  }

  const tweetLimit = await getPlanMonthlyLimit("GOLD");
  const existingSub = await Subscription.findOne({ userId: userDoc._id });
  const subExpiry = existingSub?.endDate ? new Date(existingSub.endDate) : null;
  const needsSubSync =
    !existingSub ||
    existingSub.plan !== "GOLD" ||
    existingSub.status !== "ACTIVE" ||
    existingSub.tweetLimit !== tweetLimit ||
    !subExpiry ||
    subExpiry <= minExpiryThreshold;

  if (needsSubSync) {
    await Subscription.findOneAndUpdate(
      { userId: userDoc._id },
      {
        $set: {
          userId: userDoc._id,
          plan: "GOLD",
          tweetLimit,
          status: "ACTIVE",
          startDate: existingSub?.startDate || now,
          endDate: targetExpiry,
        },
        $setOnInsert: {
          tweetsUsed: userDoc.tweetsThisMonth || 0,
        },
      },
      { upsert: true }
    );
  }

  return userDoc;
}

/**
 * Upgrades all existing MongoDB users matching GOLD_MEMBER_EMAILS to 1-year
 * Gold membership, verified status, and Gold crown badge.
 */
export async function syncConfiguredGoldMembers({
  durationDays = ONE_YEAR_DAYS,
  minRemainingDays = 180,
} = {}) {
  const emails = getConfiguredGoldEmails();
  if (emails.length === 0) return [];

  const users = await User.find({ email: { $in: emails } }).select("-password");
  const syncedEmails = [];

  for (const userDoc of users) {
    await ensureConfiguredGoldMembership(userDoc, {
      durationDays,
      minRemainingDays,
    });
    syncedEmails.push(userDoc.email);
  }

  return syncedEmails;
}
