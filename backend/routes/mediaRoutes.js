import crypto from "crypto";
import express from "express";
import multer from "multer";
import os from "os";
import path from "path";
import requireAuthUser, { requireActiveUser } from "../middlewares/requireAuthUser.js";
import { createRateLimiter } from "../middlewares/rateLimiter.js";
import User from "../modals/user.js";
import MediaUpload from "../modals/MediaUpload.js";
import {
  uploadMediaFile,
  deleteMediaAsset,
  isOwnedPublicId,
  removeTempUploadFile,
} from "../services/mediaService.js";
import {
  createScopedVerificationToken,
  verifyScopedVerificationToken,
} from "../services/otpService.js";
import {
  getWindowMetadata,
  isWithinAudioUploadWindow,
} from "../utils/istTime.js";
import { MAX_AUDIO_SIZE_BYTES } from "../utils/audioInspector.js";
import { formatSafeUser } from "../utils/userSerializer.js";

const router = express.Router();

const uploadLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyGenerator: (req) => `upload:${req.currentUser?._id || req.ip}`,
  message: "Too many media uploads. Please slow down.",
});

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, os.tmpdir()),
  filename: (_req, file, cb) => {
    const safeExt = path.extname(file.originalname || "").slice(0, 12);
    cb(null, `mvx_${Date.now()}_${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_AUDIO_SIZE_BYTES, // 100 MB ceiling; image/avatar caps enforced in mediaService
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
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          error: "File exceeds maximum allowed size of 100 MB",
        });
      }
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

function enforceAudioWindow(req, res, next) {
  const now = new Date();
  if (!isWithinAudioUploadWindow(now)) {
    return res.status(403).json({
      error: "Audio uploads are allowed only between 2:00 PM and 7:00 PM IST.",
      code: "AUDIO_WINDOW_CLOSED",
      ...getWindowMetadata("audio", now),
    });
  }
  next();
}

function enforceAudioOtpToken(req, res, next) {
  try {
    const rawToken =
      req.headers["x-audio-otp-token"] || req.body?.audioVerificationToken;
    const payload = verifyScopedVerificationToken(rawToken, {
      userId: req.currentUser._id,
      purpose: "audio-tweet",
    });
    req.audioOtpPayload = payload;
    next();
  } catch (err) {
    return res.status(403).json({
      error:
        "Email OTP verification is required before uploading audio. Verify your OTP first.",
      code: "AUDIO_OTP_REQUIRED",
    });
  }
}

/**
 * GET /api/media/audio/window-status
 */
router.get("/audio/window-status", (req, res) => {
  return res.json(getWindowMetadata("audio", new Date()));
});

/**
 * POST /api/media/upload/avatar
 */
router.post(
  "/upload/avatar",
  requireAuthUser,
  requireActiveUser,
  uploadLimiter,
  acceptSingleMedia,
  async (req, res) => {
    try {
      const uploaded = await uploadMediaFile(req.uploadedFile, {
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
    } finally {
      await removeTempUploadFile(req.uploadedFile);
    }
  }
);

/**
 * POST /api/media/upload/image
 */
router.post(
  "/upload/image",
  requireAuthUser,
  requireActiveUser,
  uploadLimiter,
  acceptSingleMedia,
  async (req, res) => {
    try {
      const uploaded = await uploadMediaFile(req.uploadedFile, {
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
    } finally {
      await removeTempUploadFile(req.uploadedFile);
    }
  }
);

/**
 * POST /api/media/upload/audio
 * Enforces:
 * - Authenticated active user
 * - 2:00 PM – 7:00 PM IST window
 * - Verified email OTP token (`x-audio-otp-token`)
 * - Max 100 MB file size, valid audio format magic bytes, max 5 minutes (300s) duration
 */
router.post(
  "/upload/audio",
  requireAuthUser,
  requireActiveUser,
  uploadLimiter,
  enforceAudioWindow,
  enforceAudioOtpToken,
  acceptSingleMedia,
  async (req, res) => {
    try {
      const uploaded = await uploadMediaFile(req.uploadedFile, {
        userId: req.currentUser._id,
        category: "audio",
      });

      const record = await MediaUpload.create({
        userId: req.currentUser._id,
        category: "audio",
        publicId: uploaded.publicId,
        url: uploaded.url,
        format: uploaded.format,
        bytes: uploaded.bytes,
        durationSeconds: uploaded.durationSeconds,
        verifiedByOtp: true,
      });

      const audioAttachmentToken = createScopedVerificationToken({
        userId: req.currentUser._id,
        purpose: "audio-attachment",
        expiresIn: "30m",
        extra: {
          publicId: uploaded.publicId,
          mediaUploadId: String(record._id),
          durationSeconds: uploaded.durationSeconds,
        },
      });

      return res.status(200).json({
        url: uploaded.url,
        publicId: uploaded.publicId,
        format: uploaded.format,
        bytes: uploaded.bytes,
        durationSeconds: uploaded.durationSeconds,
        audioAttachmentToken,
      });
    } catch (err) {
      return res
        .status(err.statusCode || 500)
        .json({ error: err.message || "Audio upload failed" });
    } finally {
      await removeTempUploadFile(req.uploadedFile);
    }
  }
);

/**
 * DELETE /api/media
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

    await Promise.all([
      deleteMediaAsset(publicId, inferredType),
      MediaUpload.deleteOne({ publicId, userId: req.currentUser._id }),
    ]);
    return res.json({ deleted: true, publicId });
  } catch (err) {
    return res
      .status(500)
      .json({ error: err.message || "Media deletion failed" });
  }
});

export default router;
