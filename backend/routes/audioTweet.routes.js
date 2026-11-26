import express from "express";
import multer from "multer";
import Tweet from "../modals/Tweet.js";
import requireAuthUser from "../middlewares/requireAuthUser.js";
import { uploadMediaBuffer } from "../services/mediaService.js";

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

// ⏰ IST time check
function isWithinISTWindow() {
  const ist = new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
  );
  const hour = ist.getHours();
  return hour >= 14 && hour < 19;
}

router.post("/audio", requireAuthUser, upload.single("audio"), async (req, res) => {
  try {
    if (!isWithinISTWindow()) {
      return res.status(403).json({
        error: "Audio tweets allowed only between 2 PM – 7 PM IST",
      });
    }

    const audioDuration = Number(req.body.audioDuration);
    if (audioDuration > 300) {
      return res.status(400).json({ error: "Audio exceeds 5 minutes" });
    }

    const uploaded = await uploadMediaBuffer(req.file, {
      userId: req.currentUser._id,
      category: "audio",
    });

    const tweet = await Tweet.create({
      author: req.currentUser._id,
      content: req.body.content?.trim() || "Audio Tweet",
      isAudioTweet: true,
      audioUrl: uploaded.url,
      audioPublicId: uploaded.publicId,
      audioDuration: Number.isFinite(audioDuration) ? audioDuration : null,
    });

    await tweet.populate("author", "-password");
    res.json(tweet);
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

export default router;
