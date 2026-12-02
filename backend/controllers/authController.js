import mongoose from "mongoose";
import User from "../modals/user.js";
import {
  sendPasswordResetNoticeEmail,
  sendSecurityAlertEmail,
} from "../services/emailService.js";
import {
  issueOtp,
  validateAndConsumeOtp,
} from "../services/otpService.js";

/**
 * Triggers Firebase's password reset email via Identity Toolkit REST API
 * when FIREBASE_WEB_API_KEY is configured and the frontend didn't already send it.
 */
async function triggerFirebasePasswordReset(email) {
  const apiKey = process.env.FIREBASE_WEB_API_KEY;
  if (!apiKey) return false;

  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestType: "PASSWORD_RESET",
        email,
      }),
    }
  );
  return res.ok;
}

// ================= FORGOT PASSWORD =================
export const forgotPassword = async (req, res) => {
  try {
    const emailInput = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const phoneInput = typeof req.body?.phone === "string" ? req.body.phone.trim() : "";
    const clientResetSent = Boolean(req.body?.clientResetSent);

    if (!emailInput && !phoneInput) {
      return res.status(400).json({ message: "Enter your registered email or phone number." });
    }

    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ message: "Password reset is temporarily unavailable. Please try again later." });
    }

    const user = emailInput
      ? await User.findOne({ email: emailInput })
      : await User.findOne({ phone: phoneInput });

    // Keep the response generic to avoid revealing whether an account exists.
    if (!user) {
      return res.json({ message: "If an account matches those details, password reset instructions will be sent to its registered email." });
    }

    const now = new Date();
    const istParts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(now);
    const part = (type) => Number(istParts.find((item) => item.type === type)?.value);
    const istDayStart = new Date(Date.UTC(part("year"), part("month") - 1, part("day")) - 330 * 60 * 1000);

    const updated = await User.updateOne(
      { _id: user._id, $or: [
        { lastPasswordResetRequest: null },
        { lastPasswordResetRequest: { $exists: false } },
        { lastPasswordResetRequest: { $lt: istDayStart } },
      ] },
      { $set: { lastPasswordResetRequest: now } }
    );

    if (!updated.modifiedCount) {
      return res.status(429).json({ message: "You can use this option only one time per day." });
    }

    const registeredEmail = user.email;
    if (!clientResetSent || emailInput !== registeredEmail) {
      const sent = await triggerFirebasePasswordReset(registeredEmail);
      if (!sent) {
        return res.status(503).json({ message: "Password reset email could not be sent. Please contact support." });
      }
    }

    await sendPasswordResetNoticeEmail({ to: registeredEmail });
    return res.json({ message: "Password reset instructions have been sent to your registered email." });
  } catch (error) {
    console.error("Forgot password error:", error.message);
    return res.status(500).json({ message: "Unable to process password reset request" });
  }
};

// ================= ACCOUNT VERIFICATION OTP =================
export const sendVerificationOtp = async (req, res) => {
  try {
    const email = req.currentUser?.email || req.body?.email;
    const userId = req.currentUser?._id || null;

    const result = await issueOtp({
      email,
      userId,
      purpose: "account-verification",
      purposeLabel: "Account Verification",
    });

    return res.json({
      message: "Account verification code sent to your email",
      expiresAt: result.expiresAt,
      resendCount: result.resendCount,
    });
  } catch (error) {
    return res
      .status(error.statusCode || 500)
      .json({ message: error.message || "Failed to send verification code" });
  }
};

export const verifyEmailOtp = async (req, res) => {
  try {
    const email = req.currentUser?.email || req.body?.email;
    const otp = req.body?.otp;

    await validateAndConsumeOtp({
      email,
      otp,
      purpose: "account-verification",
    });

    return res.json({
      verified: true,
      message: "Email verified successfully",
    });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      verified: false,
      message: error.message || "Invalid or expired verification code",
    });
  }
};

// ================= SECURITY NOTIFICATION =================
export const sendSecurityAlert = async (req, res) => {
  try {
    const email = req.currentUser?.email;
    const title = req.body?.title || "Account Security Update";
    const message =
      req.body?.message ||
      "A security-sensitive action occurred on your Mavix account.";

    await sendSecurityAlertEmail({ to: email, title, message });
    return res.json({ sent: true });
  } catch (error) {
    return res
      .status(500)
      .json({ message: error.message || "Failed to send security alert" });
  }
};

// ================= LOGIN / SIGNUP (handled by Firebase) =================
export const login = async (req, res) => {
  return res.json({ message: "login ok" });
};

export const signup = async (req, res) => {
  return res.json({ message: "signup ok" });
};
