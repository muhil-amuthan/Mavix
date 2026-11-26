import Notification from "../modals/Notification.js";

/**
 * Creates a social notification while skipping self-notifications and
 * preventing duplicate unread follow/like/retweet alerts for the same target.
 */
export async function createNotification({
  recipient,
  sender,
  type,
  tweet = null,
  comment = null,
}) {
  try {
    if (!recipient || !sender) return null;
    if (String(recipient) === String(sender)) return null;

    if (type !== "comment") {
      const existing = await Notification.findOne({
        recipient,
        sender,
        type,
        tweet: tweet || null,
        read: false,
      });
      if (existing) return existing;
    }

    return await Notification.create({
      recipient,
      sender,
      type,
      tweet,
      comment,
    });
  } catch (err) {
    console.error("Notification creation failed:", err.message);
    return null;
  }
}
