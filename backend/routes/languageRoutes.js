import express from "express";
import requireAuthUser, { requireActiveUser } from "../middlewares/requireAuthUser.js";
import { createRateLimiter } from "../middlewares/rateLimiter.js";
import {
  sendLanguageOtp,
  verifyLanguageOtp,
} from "../controllers/languageController.js";

const router = express.Router();

const langOtpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyGenerator: (req) => `lang:${req.currentUser?._id || req.ip}`,
  message: "Too many language verification attempts. Please wait a few minutes.",
});

router.post(
  "/send-otp",
  requireAuthUser,
  requireActiveUser,
  langOtpLimiter,
  sendLanguageOtp
);

router.post(
  "/verify-otp",
  requireAuthUser,
  requireActiveUser,
  langOtpLimiter,
  verifyLanguageOtp
);

export default router;
