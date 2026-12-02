import SubscriptionPlan from "../modals/SubscriptionPlan.js";

export const FREE_SUBSCRIPTION_PLAN = {
  key: "FREE",
  name: "FREE",
  label: "Free",
  priceInr: 0,
  amountPaise: 0,
  tweetLimit: 1,
  durationDays: 30,
  description: "Default starter plan with 1 tweet per month.",
  features: [
    "Maximum 1 tweet per month",
    "Standard feed, search & social interactions",
    "Upgrade anytime during 10:00 AM – 11:00 AM IST",
  ],
  badgeText: "Default Tier",
  highlighted: false,
  isActive: true,
};

export const DEFAULT_SUBSCRIPTION_PLANS = {
  BRONZE: {
    key: "BRONZE",
    name: "BRONZE",
    label: "Bronze",
    priceInr: 100,
    amountPaise: 10000,
    tweetLimit: 3,
    durationDays: 30,
    description:
      "Ideal starter membership for regular creators ready to move beyond the Free 1-post/month limit.",
    features: [
      "Up to 3 tweets per month (vs 1 on Free)",
      "Image & audio tweet uploads via Cloudinary",
      "PDF payment invoice & email confirmation",
    ],
    badgeText: "Starter Tier",
    highlighted: false,
    isActive: true,
  },
  SILVER: {
    key: "SILVER",
    name: "SILVER",
    label: "Silver",
    priceInr: 300,
    amountPaise: 30000,
    tweetLimit: 5,
    durationDays: 30,
    description:
      "Built for active voices sharing more weekly updates, threads, images, and audio conversations.",
    features: [
      "Up to 5 tweets per month (+2 more than Bronze)",
      "Includes all Bronze media & audio capabilities",
      "30-day active creator quota tracked in Account & Membership",
    ],
    badgeText: "Creator Tier",
    highlighted: false,
    isActive: true,
  },
  GOLD: {
    key: "GOLD",
    name: "GOLD",
    label: "Gold",
    priceInr: 1000,
    amountPaise: 100000,
    tweetLimit: -1,
    durationDays: 30,
    description:
      "Full Mavix experience with unlimited monthly posting and the official Gold membership badge.",
    features: [
      "Unlimited tweets per month (removes monthly limit vs Silver)",
      "Gold membership badge displayed on profile, posts, and comments",
      "Includes all Silver media, audio & PDF invoice features",
    ],
    badgeText: "Most Popular",
    highlighted: true,
    isActive: true,
  },
};

function formatPlanDoc(doc) {
  const obj = typeof doc.toObject === "function" ? doc.toObject() : doc;
  return {
    ...obj,
    name: obj.key,
  };
}

export async function ensureSeededPlans() {
  const keys = Object.keys(DEFAULT_SUBSCRIPTION_PLANS);
  const existing = await SubscriptionPlan.find({ key: { $in: keys } });
  const existingKeys = new Set(existing.map((p) => p.key));

  for (const key of keys) {
    if (!existingKeys.has(key)) {
      await SubscriptionPlan.create(DEFAULT_SUBSCRIPTION_PLANS[key]);
    }
  }
}

export async function getAllPlans({ includeFree = false } = {}) {
  await ensureSeededPlans();
  const plans = await SubscriptionPlan.find({}).sort({ priceInr: 1 });
  const formatted = plans.map(formatPlanDoc);
  return includeFree ? [FREE_SUBSCRIPTION_PLAN, ...formatted] : formatted;
}

export async function resolvePlanFromDb(planInput) {
  const key =
    typeof planInput === "string" ? planInput.trim().toUpperCase() : "";
  if (!DEFAULT_SUBSCRIPTION_PLANS[key]) return null;
  await ensureSeededPlans();
  const doc = await SubscriptionPlan.findOne({ key, isActive: true });
  return doc ? formatPlanDoc(doc) : null;
}

export async function getPlanDetails(tierInput) {
  const tier = String(tierInput || "free").trim().toLowerCase();
  if (tier === "free") return FREE_SUBSCRIPTION_PLAN;
  const key = tier.toUpperCase();
  const doc = await SubscriptionPlan.findOne({ key });
  if (doc) return formatPlanDoc(doc);
  return DEFAULT_SUBSCRIPTION_PLANS[key] || FREE_SUBSCRIPTION_PLAN;
}

export async function getPlanMonthlyLimit(tierInput) {
  const tier = String(tierInput || "free").trim().toLowerCase();
  if (tier === "free") return 1;
  const key = tier.toUpperCase();
  const doc = await SubscriptionPlan.findOne({ key });
  if (doc && typeof doc.tweetLimit === "number") {
    return doc.tweetLimit;
  }
  const fallback = DEFAULT_SUBSCRIPTION_PLANS[key];
  return fallback ? fallback.tweetLimit : 1;
}

export async function updatePlanByKey(keyInput, payload, adminUserId) {
  const key = String(keyInput || "").trim().toUpperCase();
  if (!DEFAULT_SUBSCRIPTION_PLANS[key]) {
    const err = new Error("Unsupported plan key. Must be BRONZE, SILVER, or GOLD");
    err.statusCode = 400;
    throw err;
  }

  await ensureSeededPlans();

  const updates = { updatedBy: adminUserId || null };

  if (typeof payload?.label === "string" && payload.label.trim()) {
    updates.label = payload.label.trim();
  }
  if (typeof payload?.description === "string") {
    updates.description = payload.description.trim();
  }
  if (typeof payload?.badgeText === "string") {
    updates.badgeText = payload.badgeText.trim();
  }
  if (typeof payload?.highlighted === "boolean") {
    updates.highlighted = payload.highlighted;
  }
  if (typeof payload?.isActive === "boolean") {
    updates.isActive = payload.isActive;
  }
  if (payload?.priceInr !== undefined) {
    const price = Number(payload.priceInr);
    if (!Number.isFinite(price) || price < 1 || price > 100000) {
      const err = new Error("priceInr must be between ₹1 and ₹100,000");
      err.statusCode = 400;
      throw err;
    }
    updates.priceInr = Math.round(price);
    updates.amountPaise = Math.round(price) * 100;
  }
  if (payload?.tweetLimit !== undefined) {
    const limit = Number(payload.tweetLimit);
    if (!Number.isFinite(limit) || (limit !== -1 && limit < 1)) {
      const err = new Error("tweetLimit must be >= 1 or -1 for unlimited");
      err.statusCode = 400;
      throw err;
    }
    updates.tweetLimit = Math.trunc(limit);
  }
  if (payload?.durationDays !== undefined) {
    const days = Number(payload.durationDays);
    if (!Number.isFinite(days) || days < 1 || days > 365) {
      const err = new Error("durationDays must be between 1 and 365");
      err.statusCode = 400;
      throw err;
    }
    updates.durationDays = Math.trunc(days);
  }
  if (Array.isArray(payload?.features)) {
    updates.features = payload.features
      .filter((f) => typeof f === "string" && f.trim())
      .map((f) => f.trim())
      .slice(0, 10);
  }

  const updated = await SubscriptionPlan.findOneAndUpdate(
    { key },
    { $set: updates },
    { new: true }
  );
  return formatPlanDoc(updated);
}
