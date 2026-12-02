import Tweet from "../modals/Tweet.js";
import { createAuthorizedTweet, TWEET_AUTHOR_FIELDS } from "../services/tweetService.js";
import { serializeTweetDoc } from "../routes/socialRoutes.js";

export const createTweet = async (req, res) => {
  try {
    const created = await createAuthorizedTweet({
      currentUser: req.currentUser,
      body: req.body,
    });
    return res.status(201).json(created);
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      error: error.message,
      message: error.message,
      ...(error.code ? { code: error.code } : {}),
    });
  }
};

export const getTweets = async (req, res) => {
  try {
    const tweets = await Tweet.find()
      .sort({ createdAt: -1 })
      .populate("author", TWEET_AUTHOR_FIELDS);

    return res.json(tweets.map(serializeTweetDoc));
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
};
