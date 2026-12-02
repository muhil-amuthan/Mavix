import express from "express";
import requireAuthUser, {
  optionalAuthUser,
  requireActiveUser,
} from "../middlewares/requireAuthUser.js";
import { createTweet, getTweets } from "../controllers/tweetController.js";

const router = express.Router();

// Protect tweet creation via /api/tweet/post identically to /post so limits cannot be bypassed
router.post("/post", requireAuthUser, requireActiveUser, createTweet);
router.get("/post", optionalAuthUser, getTweets);

export default router;
