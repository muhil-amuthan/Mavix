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
    const rawEmail =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";
    const clientResetSent = Boolean(req.body?.clientResetSent);

    if (!rawEmail || !rawEmail.includes("@")) {
      return res.status(400).json({
        message: "A valid email address is required",
      });
    }

    let user = null;
    if (mongoose.connection.readyState === 1) {
      user = await User.findOne({ email: rawEmail });

      if (user?.lastPasswordResetRequest) {
        const last = new Date(user.lastPasswordResetRequest);
        const now = new Date();

        const sameDay =
          last.getDate() === now.getDate() &&
          last.getMonth() === now.getMonth() &&
          last.getFullYear() === now.getFullYear();

        if (sameDay) {
          return res.status(429).json({
            message: "You can request a password reset only once per day",
          });
        }
      }

      if (user) {
        user.lastPasswordResetRequest = new Date();
        await user.save();
      }
    }

    if (!clientResetSent) {
      await triggerFirebasePasswordReset(rawEmail);
    }

    // Send Mavix-branded security notification email via Gmail SMTP
    // (never generates or emails plaintext passwords)
    await sendPasswordResetNoticeEmail({ to: rawEmail });

    return res.json({
      message:
        "Password reset instructions and a security alert have been sent to your email.",
    });
  } catch (error) {
    console.error("Forgot password error:", error.message);
    return res.status(500).json({
      message: "Unable to process password reset request",
    });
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
