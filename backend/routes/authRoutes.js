import express from "express";
import {
  login,
  signup,
  forgotPassword,
  requestForgotPasswordOtp,
  verifyForgotPasswordOtp,
  generateSecureLettersPassword,
  completeForgotPasswordReset,
  sendVerificationOtp,
  verifyEmailOtp,
  sendSecurityAlert,
  initiateSessionController,
  verifyChromeSessionOtpController,
  resendChromeSessionOtpController,
  logoutController,
  getLoginHistoryController,
  revokeSessionController,
  revokeOtherSessionsController,
} from "../controllers/authController.js";
import requireAuthUser from "../middlewares/requireAuthUser.js";
import { createRateLimiter } from "../middlewares/rateLimiter.js";

const router = express.Router();

const forgotLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyGenerator: (req) => `forgot:${req.ip}`,
  message: "Too many password recovery attempts. Please wait a few minutes.",
});

const generatorLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: (req) => `pwgen:${req.ip}`,
  message: "Too many password generation requests. Please slow down.",
});

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  keyGenerator: (req) => `login:${req.ip}`,
  message: "Too many login attempts. Please try again shortly.",
});

router.post("/login", loginLimiter, login);
router.post("/signup", signup);

// Forgot password & secure letters-only password generator
router.post("/forgot-password", forgotLimiter, forgotPassword);
router.post("/forgot-password/request", forgotLimiter, requestForgotPasswordOtp);
router.post("/forgot-password/verify-otp", forgotLimiter, verifyForgotPasswordOtp);
router.post("/forgot-password/reset", forgotLimiter, completeForgotPasswordReset);
router.post("/password-generator", generatorLimiter, generateSecureLettersPassword);

// Login session, Chrome OTP, Mobile time enforcement, and Login History
router.post("/session/initiate", loginLimiter, requireAuthUser, initiateSessionController);
router.post("/session/verify-otp", loginLimiter, verifyChromeSessionOtpController);
router.post("/session/resend-otp", loginLimiter, resendChromeSessionOtpController);
router.post("/logout", requireAuthUser, logoutController);
router.get("/login-history", requireAuthUser, getLoginHistoryController);
router.delete("/sessions/:sessionId", requireAuthUser, revokeSessionController);
router.post("/sessions/revoke-others", requireAuthUser, revokeOtherSessionsController);

router.post("/send-verification-otp", sendVerificationOtp);
router.post("/verify-email-otp", verifyEmailOtp);
router.post("/security-alert", requireAuthUser, sendSecurityAlert);

export default router;
