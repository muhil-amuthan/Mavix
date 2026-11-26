import Subscription from "../modals/Subscription.js";
import { SUBSCRIPTION_PLANS } from "../services/paymentService.js";

export const getMySubscription = async (req, res) => {
  try {
    const subscription = await Subscription.findOne({
      userId: req.currentUser._id,
    });

    if (!subscription) {
      return res.json({
        userId: req.currentUser._id,
        plan: (req.currentUser.subscription || "free").toUpperCase(),
        tweetLimit: 1,
        tweetsUsed: req.currentUser.tweetsThisMonth || 0,
        status: "ACTIVE",
        startDate: null,
        endDate: req.currentUser.subscriptionExpiry || null,
      });
    }

    return res.json(subscription);
  } catch (err) {
    return res.status(500).json({ error: "Failed to fetch subscription" });
  }
};

export const listPlans = (req, res) => {
  return res.json(Object.values(SUBSCRIPTION_PLANS));
};
