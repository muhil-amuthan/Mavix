import {
  issueOtp,
  validateAndConsumeOtp,
} from "../services/otpService.js";

export const sendOtp = async (req, res) => {
  try {
    const email = req.currentUser?.email || req.body?.email;
    const userId = req.currentUser?._id || req.body?.userId || null;
    const purpose = req.body?.purpose || "audio-tweet";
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
    const email = req.currentUser?.email || req.body?.email;
    const otp = req.body?.otp;
    const purpose = req.body?.purpose || "audio-tweet";

    await validateAndConsumeOtp({ email, otp, purpose });

    return res.json({ verified: true, otpVerified: true });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      verified: false,
      otpVerified: false,
      message: error.message || "Invalid or expired OTP",
    });
  }
};
