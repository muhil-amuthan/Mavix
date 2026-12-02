import cron from "node-cron";
import Subscription from "../modals/Subscription.js";
import SubscriptionHistory from "../modals/SubscriptionHistory.js";
import User from "../modals/user.js";

cron.schedule("0 0 * * *", async () => {
  try {
    const expired = await Subscription.find({
      status: "ACTIVE",
      endDate: { $lt: new Date() },
    });

    for (const sub of expired) {
      sub.plan = "FREE";
      sub.tweetLimit = 1;
      sub.tweetsUsed = 0;
      sub.status = "EXPIRED";
      await sub.save();

      await SubscriptionHistory.updateMany(
        { userId: sub.userId, status: "ACTIVE" },
        { $set: { status: "EXPIRED" } }
      );

      const owner = await User.findById(sub.userId);
      if (owner) {
        owner.subscription = "free";
        owner.tweetsThisMonth = 0;
        owner.subscriptionExpiry = null;
        if (owner.verifiedBadge === "gold" && !owner.isVerified) {
          owner.verifiedBadge = "none";
        }
        await owner.save();
      }
    }

    if (expired.length > 0) {
      console.log(`Expired ${expired.length} subscriptions`);
    }
  } catch (err) {
    console.error("Subscription expiry job failed:", err.message);
  }
});
