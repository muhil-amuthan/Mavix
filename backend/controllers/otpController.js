import {
  issueOtp,
  validateAndConsumeOtp,
  createScopedVerificationToken,
} from "../services/otpService.js";
import { getWindowMetadata, isWithinAudioUploadWindow } from "../utils/istTime.js";
import User from "../modals/user.js";

export const sendOtp = async (req, res) => {
  try {
    const purpose = String(req.body?.purpose || "audio-tweet").trim();
    const email = req.currentUser?.email;
    const userId = req.currentUser?._id;

    if (!email) {
      return res.status(400).json({
        message: "A verified account email address is required",
      });
    }

    if (purpose === "audio-tweet" && !isWithinAudioUploadWindow(new Date())) {
      return res.status(403).json({
        message: "Audio uploads are allowed only between 2:00 PM and 7:00 PM IST.",
        code: "AUDIO_WINDOW_CLOSED",
        ...getWindowMetadata("audio", new Date()),
      });
    }

    const purposeLabel =
      purpose === "account-verification"
        ? "Account Verification"
        : purpose === "language"
        ? "Language Change Verification"
        : "Audio Tweet Upload Verification";

    const result = await issueOtp({
      channel: "email",
      target: email,
      userId,
      purpose,
      purposeLabel,
    });

    return res.json({
      message: "Verification OTP sent to your registered email",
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
    const purpose = String(req.body?.purpose || "audio-tweet").trim();

    if (!email) {
      return res.status(400).json({
        verified: false,
        otpVerified: false,
        message: "Account email is required",
      });
    }

    await validateAndConsumeOtp({
      channel: "email",
      target: email,
      otp,
      purpose,
    });

    if (purpose === "account-verification" && req.currentUser) {
      await User.updateOne(
        { _id: req.currentUser._id },
        { $set: { emailVerified: true } }
      );
    }

    const audioVerificationToken =
      purpose === "audio-tweet"
        ? createScopedVerificationToken({
            userId: req.currentUser._id,
            purpose: "audio-tweet",
            expiresIn: "20m",
          })
        : undefined;

    return res.json({
      verified: true,
      otpVerified: true,
      ...(audioVerificationToken ? { audioVerificationToken } : {}),
    });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      verified: false,
      otpVerified: false,
      message: error.message || "Invalid or expired OTP",
    });
  }
};
