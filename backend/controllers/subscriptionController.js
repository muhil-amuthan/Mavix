import Subscription from "../modals/Subscription.js";
import SubscriptionHistory from "../modals/SubscriptionHistory.js";
import { SUBSCRIPTION_PLANS, getAllPlans } from "../services/paymentService.js";
import { getPlanDetails, getPlanMonthlyLimit } from "../services/planService.js";
import { computeEffectivePlan } from "../utils/userSerializer.js";
import { getWindowMetadata } from "../utils/istTime.js";

export const getMySubscription = async (req, res) => {
  try {
    const effectiveTier = computeEffectivePlan(req.currentUser).toUpperCase();
    const planDetails = await getPlanDetails(effectiveTier);
    const subscription = await Subscription.findOne({
      userId: req.currentUser._id,
    });

    const tweetLimit = await getPlanMonthlyLimit(effectiveTier);
    const paymentWindow = getWindowMetadata("payment", new Date());

    if (!subscription || effectiveTier === "FREE") {
      return res.json({
        userId: req.currentUser._id,
        plan: effectiveTier,
        label: planDetails?.label || effectiveTier,
        priceInr: planDetails?.priceInr ?? 0,
        tweetLimit,
        tweetsUsed: req.currentUser.tweetsThisMonth || 0,
        status: "ACTIVE",
        startDate: subscription?.startDate || req.currentUser.createdAt || null,
        endDate: req.currentUser.subscriptionExpiry || null,
        renewalDate: req.currentUser.subscriptionExpiry || null,
        paymentWindow,
      });
    }

    return res.json({
      ...subscription.toObject(),
      plan: effectiveTier,
      label: planDetails?.label || effectiveTier,
      priceInr: planDetails?.priceInr ?? 0,
      tweetLimit,
      tweetsUsed: req.currentUser.tweetsThisMonth ?? subscription.tweetsUsed ?? 0,
      renewalDate: subscription.endDate || req.currentUser.subscriptionExpiry || null,
      paymentWindow,
    });
  } catch {
    return res.status(500).json({ error: "Failed to fetch subscription" });
  }
};

export const listPlans = async (req, res) => {
  const includeFree = req.query?.includeFree === "true";
  try {
    const plans = await getAllPlans({ includeFree });
    return res.json(plans);
  } catch {
    return res.json(Object.values(SUBSCRIPTION_PLANS));
  }
};

export const getSubscriptionHistory = async (req, res) => {
  try {
    const history = await SubscriptionHistory.find({
      userId: req.currentUser._id,
    })
      .sort({ createdAt: -1 })
      .limit(50);

    return res.json(history);
  } catch {
    return res.status(500).json({ error: "Failed to fetch subscription history" });
  }
};
