import express from "express";
import {
  login,
  signup,
  forgotPassword,
  sendVerificationOtp,
  verifyEmailOtp,
  sendSecurityAlert,
} from "../controllers/authController.js";
import requireAuthUser from "../middlewares/requireAuthUser.js";

const router = express.Router();

router.post("/login", login);
router.post("/signup", signup);
router.post("/forgot-password", forgotPassword);
router.post("/send-verification-otp", sendVerificationOtp);
router.post("/verify-email-otp", verifyEmailOtp);
router.post("/security-alert", requireAuthUser, sendSecurityAlert);

export default router;
