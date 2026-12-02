import express from "express";
import requireAuthUser, { requireActiveUser } from "../middlewares/requireAuthUser.js";
import { createRateLimiter } from "../middlewares/rateLimiter.js";
import { sendOtp, verifyOtp } from "../controllers/otpController.js";

const router = express.Router();

const otpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyGenerator: (req) => `otp:${req.currentUser?._id || req.ip}`,
  message: "Too many OTP requests. Please wait a few minutes.",
});

// Require authenticated user on all /otp routes so OTPs cannot be forged for other emails
router.post("/send", requireAuthUser, requireActiveUser, otpLimiter, sendOtp);
router.post("/verify", requireAuthUser, requireActiveUser, otpLimiter, verifyOtp);
router.post("/verify-otp", requireAuthUser, requireActiveUser, otpLimiter, verifyOtp);

export default router;
