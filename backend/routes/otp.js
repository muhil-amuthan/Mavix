import express from "express";
import { sendOtp, verifyOtp } from "../controllers/otpController.js";
import requireAuthUser, { requireActiveUser } from "../middlewares/requireAuthUser.js";

const router = express.Router();
router.post("/send", requireAuthUser, requireActiveUser, sendOtp);
router.post("/verify", requireAuthUser, requireActiveUser, verifyOtp);
router.post("/verify-otp", requireAuthUser, requireActiveUser, verifyOtp);
export default router;
