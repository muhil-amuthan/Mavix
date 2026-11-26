import express from "express";
import { sendOtp, verifyOtp } from "../controllers/otpController.js";

const router = express.Router();

// POST /otp/send
router.post("/send", sendOtp);

// POST /otp/verify
router.post("/verify", verifyOtp);

// Alias used by OTPModal.tsx
router.post("/verify-otp", verifyOtp);

export default router;
