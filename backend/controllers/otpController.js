import User from "../modals/user.js";
import {
  issueOtp,
  validateAndConsumeOtp,
} from "../services/otpService.js";

export const sendOtp = async (req, res) => {
  try {
    const email = req.currentUser?.email;
    const userId = req.currentUser?._id;
    const purpose = "audio-tweet";
    if (!email || !userId) return res.status(401).json({ message: "Sign in to request an audio verification code." });
    const purposeLabel =
      purpose === "account-verification"
        ? "Account Verification"
        : purpose === "language"
        ? "Language Change Verification"
        : "Audio Tweet Verification";

    const result = await issueOtp({
      email,
      userId,
      purpose,
      purposeLabel,
    });

    return res.json({
      message: "Verification OTP sent to your email",
      expiresAt: result.expiresAt,
      resendCount: result.resendCount,
    });
  } catch (error) {
    return res
      .status(error.statusCode || 500)
      .json({ message: error.message || "Failed to send OTP" });
  }
};

export const verifyOtp = async (req, res) => {
  try {
    const email = req.currentUser?.email;
    const otp = req.body?.otp;
    const purpose = "audio-tweet";
    if (!email || !req.currentUser?._id) return res.status(401).json({ verified: false, message: "Sign in first." });

    await validateAndConsumeOtp({ email, otp, purpose });
    await User.findByIdAndUpdate(req.currentUser._id, { $set: { audioOtpVerifiedUntil: new Date(Date.now() + 10 * 60 * 1000) } });
    return res.json({ verified: true, otpVerified: true, message: "Audio upload verified for 10 minutes." });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      verified: false,
      otpVerified: false,
      message: error.message || "Invalid or expired OTP",
    });
  }
};
