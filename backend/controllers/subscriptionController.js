import Subscription from "../modals/Subscription.js";
import { SUBSCRIPTION_PLANS, getAllPlans } from "../services/paymentService.js";
import { getPlanMonthlyLimit } from "../services/planService.js";

export const getMySubscription = async (req, res) => {
  try {
    const subscription = await Subscription.findOne({
      userId: req.currentUser._id,
    });

    if (!subscription) {
      const tier = (req.currentUser.subscription || "free").toUpperCase();
      const tweetLimit = await getPlanMonthlyLimit(tier);
      return res.json({
        userId: req.currentUser._id,
        plan: tier,
        tweetLimit,
        tweetsUsed: req.currentUser.tweetsThisMonth || 0,
        status: "ACTIVE",
        startDate: null,
        endDate: req.currentUser.subscriptionExpiry || null,
      });
    }

    return res.json({
      ...subscription.toObject(),
      tweetsUsed: req.currentUser.tweetsThisMonth ?? subscription.tweetsUsed ?? 0,
    });
  } catch (err) {
    return res.status(500).json({ error: "Failed to fetch subscription" });
  }
};

export const listPlans = async (req, res) => {
  try {
    const plans = await getAllPlans();
    return res.json(plans);
  } catch {
    return res.json(Object.values(SUBSCRIPTION_PLANS));
  }
};
