import {
  issueOtp,
  validateAndConsumeOtp,
} from "../services/otpService.js";

export const sendLanguageOtp = async (req, res) => {
  try {
    const { email, language } = req.body || {};

    if (!email) {
      return res
        .status(400)
        .json({ message: "Email is required for language OTP verification" });
    }

    await issueOtp({
      email,
      purpose: "language",
      purposeLabel: `Language Change (${String(language || "").toUpperCase()})`,
    });

    return res.json({
      message: "OTP sent to your registered email",
    });
  } catch (error) {
    return res
      .status(error.statusCode || 500)
      .json({ message: error.message || "Failed to send language OTP" });
  }
};

export const verifyLanguageOtp = async (req, res) => {
  try {
    const { email, otp } = req.body || {};

    await validateAndConsumeOtp({
      email,
      otp,
      purpose: "language",
    });

    return res.json({ message: "OTP verified" });
  } catch (error) {
    return res
      .status(error.statusCode || 400)
      .json({ message: error.message || "Invalid or expired OTP" });
  }
};
