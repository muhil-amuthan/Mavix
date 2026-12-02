import express from "express";
import multer from "multer";
import requireAuthUser, { requireActiveUser } from "../middlewares/requireAuthUser.js";
import User from "../modals/user.js";
import {
  uploadMediaBuffer,
  deleteMediaAsset,
  isOwnedPublicId,
} from "../services/mediaService.js";
import { formatSafeUser } from "../utils/userSerializer.js";

const router = express.Router();

function isWithinISTAudioWindow() {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);
  const totalMinutes = hour * 60 + minute;
  return totalMinutes >= 840 && totalMinutes < 1140;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 100 * 1024 * 1024, // Audio ceiling; per-category limits are enforced below.
  },
});

function acceptSingleMedia(req, res, next) {
  const handler = upload.fields([
    { name: "file", maxCount: 1 },
    { name: "image", maxCount: 1 },
    { name: "audio", maxCount: 1 },
  ]);

  handler(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ error: err.message });
    }
    if (err) {
      return res.status(400).json({ error: err.message || "Invalid upload" });
    }
    const files = req.files || {};
    req.uploadedFile =
      files.file?.[0] || files.image?.[0] || files.audio?.[0] || null;
    next();
  });
}

/**
 * POST /api/media/upload/avatar
 * Uploads and optimizes a user profile avatar, replaces previous owned avatar in Cloudinary,
 * and saves the secure URL on the MongoDB User document.
 */
router.post(
  "/upload/avatar",
  requireAuthUser,
  requireActiveUser,
  acceptSingleMedia,
  async (req, res) => {
    try {
      const uploaded = await uploadMediaBuffer(req.uploadedFile, {
        userId: req.currentUser._id,
        category: "avatar",
      });

      const previousPublicId = req.currentUser.avatarPublicId;

      const updatedUser = await User.findByIdAndUpdate(
        req.currentUser._id,
        {
          $set: {
            avatar: uploaded.url,
            avatarPublicId: uploaded.publicId,
          },
        },
        { new: true }
      ).select("-password");

      if (
        previousPublicId &&
        previousPublicId !== uploaded.publicId &&
        isOwnedPublicId(previousPublicId, req.currentUser._id)
      ) {
        await deleteMediaAsset(previousPublicId, "image");
      }

      return res.status(200).json({
        url: uploaded.url,
        publicId: uploaded.publicId,
        user: formatSafeUser(updatedUser),
      });
    } catch (err) {
      return res
        .status(err.statusCode || 500)
        .json({ error: err.message || "Avatar upload failed" });
    }
  }
);

/**
 * POST /api/media/upload/image
 * Uploads a tweet image to Cloudinary and returns its secure URL + publicId.
 */
router.post(
  "/upload/image",
  requireAuthUser,
  requireActiveUser,
  acceptSingleMedia,
  async (req, res) => {
    try {
      const uploaded = await uploadMediaBuffer(req.uploadedFile, {
        userId: req.currentUser._id,
        category: "image",
      });

      return res.status(200).json({
        url: uploaded.url,
        publicId: uploaded.publicId,
      });
    } catch (err) {
      return res
        .status(err.statusCode || 500)
        .json({ error: err.message || "Image upload failed" });
    }
  }
);

/**
 * POST /api/media/upload/audio
 * Uploads an audio tweet file to Cloudinary and returns its secure URL + publicId.
 */
router.post(
  "/upload/audio",
  requireAuthUser,
  requireActiveUser,
  acceptSingleMedia,
  async (req, res) => {
    try {
      if (!isWithinISTAudioWindow()) {
        return res.status(403).json({ error: "Audio tweets are allowed only between 2 PM and 7 PM IST." });
      }
      const duration = Number(req.body?.audioDuration);
      if (!Number.isFinite(duration) || duration <= 0 || duration > 300) {
        return res.status(400).json({ error: "Audio duration must be greater than 0 and no more than 5 minutes." });
      }
      const verifiedUser = await User.findOneAndUpdate(
        { _id: req.currentUser._id, audioOtpVerifiedUntil: { $gt: new Date() } },
        { $unset: { audioOtpVerifiedUntil: 1 } },
        { new: true }
      ).select("_id");
      if (!verifiedUser) {
        return res.status(403).json({ error: "Verify the email OTP before uploading an audio tweet." });
      }
      const uploaded = await uploadMediaBuffer(req.uploadedFile, {
        userId: req.currentUser._id,
        category: "audio",
      });
      return res.status(200).json({ url: uploaded.url, publicId: uploaded.publicId });
    } catch (err) {
      return res
        .status(err.statusCode || 500)
        .json({ error: err.message || "Audio upload failed" });
    }
  }
);

/**
 * DELETE /api/media
 * Deletes a Cloudinary asset ONLY if its publicId is owned by req.currentUser.
 */
router.delete("/", requireAuthUser, async (req, res) => {
  try {
    const { publicId, resourceType } = req.body || {};
    if (!publicId || typeof publicId !== "string") {
      return res.status(400).json({ error: "publicId is required" });
    }

    if (!isOwnedPublicId(publicId, req.currentUser._id)) {
      return res.status(403).json({
        error: "You are not authorized to delete this media asset",
      });
    }

    const inferredType =
      resourceType ||
      (publicId.startsWith("mavix/audio/") ? "video" : "image");

    await deleteMediaAsset(publicId, inferredType);
    return res.json({ deleted: true, publicId });
  } catch (err) {
    return res
      .status(500)
      .json({ error: err.message || "Media deletion failed" });
  }
});

export default router;
