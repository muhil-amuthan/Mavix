export function isUserAdmin(user) {
  if (!user) return false;
  if (user.role === "admin") return true;

  const adminAllowlist = String(process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  return Boolean(user.email && adminAllowlist.includes(user.email.toLowerCase()));
}

export function computeEffectivePlan(user) {
  let tier = String(user?.subscription || "free").toLowerCase();
  if (
    tier !== "free" &&
    user?.subscriptionExpiry &&
    new Date(user.subscriptionExpiry) < new Date()
  ) {
    tier = "free";
  }
  return tier;
}

export function isProfileComplete(user) {
  if (!user) return false;
  return Boolean(
    user.onboardingCompleted &&
      user.displayName &&
      user.username &&
      user.phone &&
      Array.isArray(user.interests) &&
      user.interests.length >= 2
  );
}

/**
 * Serializes a safe user object without password, enriched with server-computed
 * privilege, onboarding completion, and active badge flags.
 */
export function formatSafeUser(userDoc) {
  if (!userDoc) return null;
  const obj =
    typeof userDoc.toObject === "function" ? userDoc.toObject() : { ...userDoc };
  delete obj.password;

  const adminFlag = isUserAdmin(obj);
  const effectivePlan = computeEffectivePlan(obj);
  const hasGoldMembership = effectivePlan === "gold";
  const effectiveBadge = obj.isVerified
    ? obj.verifiedBadge && obj.verifiedBadge !== "none"
      ? obj.verifiedBadge
      : "blue"
    : hasGoldMembership
    ? "gold"
    : "none";

  return {
    ...obj,
    role: adminFlag ? "admin" : obj.role || "user",
    isAdmin: adminFlag,
    subscription: effectivePlan,
    hasGoldBadge: hasGoldMembership,
    effectiveBadge,
    preferredLanguage: obj.preferredLanguage || "en",
    emailVerified: Boolean(obj.emailVerified),
    profileCompleted: isProfileComplete(obj),
    followersCount: Array.isArray(obj.followers) ? obj.followers.length : obj.followersCount ?? 0,
    followingCount: Array.isArray(obj.following) ? obj.following.length : obj.followingCount ?? 0,
  };
}
