import crypto from "crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import User from "../modals/user.js";
import Otp from "../modals/Otp.js";
import PasswordResetToken from "../modals/PasswordResetToken.js";
import LoginSession from "../modals/LoginSession.js";
import {
  sendPasswordResetNoticeEmail,
  sendSecurityAlertEmail,
} from "../services/emailService.js";
import {
  issueOtp,
  validateAndConsumeOtp,
} from "../services/otpService.js";
import { updateFirebaseAuthPassword } from "../services/firebaseAdminService.js";
import {
  initiateLoginSession,
  completeChromeOtpLogin,
  resendChromeOtp,
  listUserLoginHistory,
  revokeUserSession,
  revokeOtherUserSessions,
} from "../services/loginSessionService.js";
import { generatePassword } from "../utils/passwordGenerator.js";
import { getIstDateKey } from "../utils/istTime.js";
import { validateAndNormalizePhone } from "../utils/validation.js";
import { extractClientIp } from "../utils/userAgentParser.js";

const DAILY_LIMIT_WARNING = "You can use this option only one time per day.";
const GENERIC_RECOVERY_MESSAGE =
  "If an account matches those details, a verification OTP has been sent.";

function parseRecoveryIdentifier(rawInput) {
  const input = String(rawInput || "").trim();
  if (!input) {
    return { valid: false, error: "Email address or phone number is required" };
  }

  if (input.includes("@")) {
    const email = input.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { valid: false, error: "Enter a valid email address" };
    }
    return { valid: true, channel: "email", target: email };
  }

  const phoneCheck = validateAndNormalizePhone(input);
  if (!phoneCheck.valid) {
    return {
      valid: false,
      error: "Enter a valid email address or mobile number",
    };
  }
  return { valid: true, channel: "sms", target: phoneCheck.normalized };
}

function hashResetToken(token) {
  return crypto
    .createHash("sha256")
    .update(String(token || "").trim())
    .digest("hex");
}

// ================= FORGOT PASSWORD (STEP 1: REQUEST OTP) =================
export const requestForgotPasswordOtp = async (req, res) => {
  try {
    const rawIdentifier =
      req.body?.identifier || req.body?.email || req.body?.phone || "";
    const parsed = parseRecoveryIdentifier(rawIdentifier);

    if (!parsed.valid) {
      return res.status(400).json({ message: parsed.error, error: parsed.error });
    }

    const user =
      parsed.channel === "email"
        ? await User.findOne({ email: parsed.target })
        : await User.findOne({ phone: parsed.target });

    // Prevent account enumeration for unknown identifiers
    if (!user) {
      return res.json({
        requested: true,
        channel: parsed.channel,
        message: GENERIC_RECOVERY_MESSAGE,
      });
    }

    // Check daily limit: 1 password-reset request per user per IST calendar day
    const todayKey = getIstDateKey(new Date());
    const lastKey =
      user.lastPasswordResetDateKey ||
      (user.lastPasswordResetRequest
        ? getIstDateKey(user.lastPasswordResetRequest)
        : null);

    if (lastKey === todayKey) {
      return res.status(429).json({
        code: "DAILY_LIMIT_REACHED",
        message: DAILY_LIMIT_WARNING,
        error: DAILY_LIMIT_WARNING,
      });
    }

    const otpResult = await issueOtp({
      channel: parsed.channel,
      target: parsed.target,
      userId: user._id,
      purpose: "forgot-password",
      purposeLabel: "Password Reset Verification",
      expiryMs: 10 * 60 * 1000, // 10 minutes
      cooldownMs: 30 * 1000,
      maxResends: 3,
      maxAttempts: 5,
    });

    user.lastPasswordResetRequest = new Date();
    user.lastPasswordResetDateKey = todayKey;
    await user.save();

    return res.json({
      requested: true,
      channel: parsed.channel,
      expiresAt: otpResult.expiresAt,
      message: GENERIC_RECOVERY_MESSAGE,
    });
  } catch (error) {
    console.error("Forgot password request error:", error.message);
    return res.status(error.statusCode || 500).json({
      ...(error.code ? { code: error.code } : {}),
      message: error.message || "Unable to process password reset request",
      error: error.message || "Unable to process password reset request",
    });
  }
};

// ================= FORGOT PASSWORD (STEP 2: VERIFY OTP) =================
export const verifyForgotPasswordOtp = async (req, res) => {
  try {
    const rawIdentifier =
      req.body?.identifier || req.body?.email || req.body?.phone || "";
    const otp = String(req.body?.otp || "").trim();

    const parsed = parseRecoveryIdentifier(rawIdentifier);
    if (!parsed.valid || !otp) {
      return res.status(400).json({
        verified: false,
        message: "Valid identifier and OTP are required",
      });
    }

    const user =
      parsed.channel === "email"
        ? await User.findOne({ email: parsed.target })
        : await User.findOne({ phone: parsed.target });

    if (!user) {
      return res.status(400).json({
        verified: false,
        message: "Invalid or expired verification code",
      });
    }

    await validateAndConsumeOtp({
      channel: parsed.channel,
      target: parsed.target,
      otp,
      purpose: "forgot-password",
    });

    // Invalidate any older unconsumed reset tokens for this user
    await PasswordResetToken.updateMany(
      { userId: user._id, used: false },
      { $set: { used: true, invalidatedAt: new Date() } }
    );

    const rawResetToken = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await PasswordResetToken.create({
      userId: user._id,
      tokenHash: hashResetToken(rawResetToken),
      expiresAt,
      used: false,
      createdIp: extractClientIp(req),
    });

    return res.json({
      verified: true,
      resetToken: rawResetToken,
      expiresAt,
      message: "OTP verified. You can now set a new password.",
    });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      verified: false,
      message: error.message || "Invalid or expired verification code",
    });
  }
};

// ================= CRYPTOGRAPHIC LETTERS-ONLY PASSWORD GENERATOR =================
export const generateSecureLettersPassword = (req, res) => {
  const requestedLength = Number(req.body?.length ?? req.query?.length ?? 12);
  const length = Number.isFinite(requestedLength)
    ? Math.max(8, Math.min(32, Math.trunc(requestedLength)))
    : 12;

  const password = generatePassword(length);
  return res.json({
    password,
    length: password.length,
    charset: "letters-only",
  });
};

// ================= FORGOT PASSWORD (STEP 3: RESET PASSWORD) =================
export const completeForgotPasswordReset = async (req, res) => {
  try {
    const resetToken = String(req.body?.resetToken || "").trim();
    const newPassword =
      typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

    if (!resetToken) {
      return res.status(400).json({
        reset: false,
        message: "Password reset token is required",
      });
    }

    if (newPassword.length < 6 || newPassword.length > 128) {
      return res.status(400).json({
        reset: false,
        message: "New password must be between 6 and 128 characters",
      });
    }

    const tokenHash = hashResetToken(resetToken);
    const tokenDoc = await PasswordResetToken.findOneAndUpdate(
      {
        tokenHash,
        used: false,
        expiresAt: { $gt: new Date() },
      },
      { $set: { used: true, invalidatedAt: new Date() } },
      { new: true }
    );

    if (!tokenDoc) {
      return res.status(400).json({
        reset: false,
        message: "Reset token is invalid or has expired. Please start again.",
      });
    }

    const user = await User.findById(tokenDoc.userId);
    if (!user) {
      return res.status(404).json({
        reset: false,
        message: "Account not found",
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    user.password = hashedPassword;
    user.hasLocalPassword = true;
    user.passwordChangedAt = new Date();
    await user.save();

    // Invalidate all reset tokens & pending forgot-password OTPs for this user
    await Promise.all([
      PasswordResetToken.updateMany(
        { userId: user._id, used: false },
        { $set: { used: true, invalidatedAt: new Date() } }
      ),
      Otp.deleteMany({ userId: user._id, purpose: "forgot-password" }),
      LoginSession.updateMany(
        { userId: user._id, isActive: true },
        {
          $set: {
            isActive: false,
            revokedAt: new Date(),
            revokedReason: "Password reset completed",
          },
        }
      ),
    ]);

    // Also update Firebase Auth password if Admin SDK credentials are configured
    let firebaseSynced = false;
    if (user.firebaseUid) {
      try {
        firebaseSynced = await updateFirebaseAuthPassword({
          firebaseUid: user.firebaseUid,
          newPassword,
        });
      } catch (fbErr) {
        console.warn("Firebase password sync warning:", fbErr.message);
      }
    }

    if (user.email) {
      sendSecurityAlertEmail({
        to: user.email,
        title: "Your Mavix Password Was Reset",
        message:
          "Your Mavix account password was recently updated and existing sessions were signed out. If you did not do this, secure your account immediately.",
      }).catch((err) => console.warn("Reset alert email warning:", err.message));
    }

    return res.json({
      reset: true,
      firebaseSynced,
      message: "Password reset successful. You can now sign in with your new password.",
    });
  } catch (error) {
    console.error("Complete password reset error:", error.message);
    return res.status(500).json({
      reset: false,
      message: "Unable to complete password reset",
    });
  }
};

// ================= LEGACY COMPATIBLE /api/auth/forgot-password =================
export const forgotPassword = async (req, res) => {
  try {
    const rawEmail =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";
    const rawPhone =
      typeof req.body?.phone === "string" ? req.body.phone.trim() : "";

    if (!rawEmail && !rawPhone) {
      return res.status(400).json({
        message: "A valid email address or phone number is required",
      });
    }

    if (mongoose.connection.readyState === 1) {
      let user = null;
      if (rawEmail) {
        user = await User.findOne({ email: rawEmail });
      } else {
        const pCheck = validateAndNormalizePhone(rawPhone);
        if (pCheck.valid) {
          user = await User.findOne({ phone: pCheck.normalized });
        }
      }

      if (user) {
        const todayKey = getIstDateKey(new Date());
        const lastKey =
          user.lastPasswordResetDateKey ||
          (user.lastPasswordResetRequest
            ? getIstDateKey(user.lastPasswordResetRequest)
            : null);

        if (lastKey === todayKey) {
          return res.status(429).json({
            code: "DAILY_LIMIT_REACHED",
            message: DAILY_LIMIT_WARNING,
          });
        }

        user.lastPasswordResetRequest = new Date();
        user.lastPasswordResetDateKey = todayKey;
        await user.save();

        if (user.email) {
          await sendPasswordResetNoticeEmail({ to: user.email }).catch(() => {});
        }
      }
    }

    return res.json({
      message: GENERIC_RECOVERY_MESSAGE,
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
      channel: "email",
      target: email,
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
      channel: "email",
      target: email,
      otp,
      purpose: "account-verification",
    });

    if (req.currentUser) {
      await User.updateOne(
        { _id: req.currentUser._id },
        { $set: { emailVerified: true } }
      );
    }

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

// ================= LOCAL PASSWORD LOGIN + SESSION / DEVICE AUTH =================
export const login = async (req, res) => {
  try {
    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";
    const password =
      typeof req.body?.password === "string" ? req.body.password : "";
    const hardwareFormFactor =
      req.body?.hardwareFormFactor === "Laptop" ? "Laptop" : "";

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }

    const user = await User.findOne({ email });
    if (!user || !user.hasLocalPassword) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const passwordMatches = await bcrypt.compare(password, user.password);
    if (!passwordMatches) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const outcome = await initiateLoginSession({
      req,
      user,
      authMethod: "local-password",
      hardwareFormFactor,
    });

    return res.status(200).json(outcome);
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      error: error.message || "Login failed",
      ...(error.code ? { code: error.code } : {}),
    });
  }
};

export const initiateSessionController = async (req, res) => {
  try {
    const provider = req.firebaseUser?.provider;
    const authMethod =
      provider === "google.com"
        ? "google"
        : provider === "local-password"
        ? "local-password"
        : "password";
    const hardwareFormFactor =
      req.body?.hardwareFormFactor === "Laptop" ? "Laptop" : "";

    const outcome = await initiateLoginSession({
      req,
      user: req.currentUser,
      authMethod,
      hardwareFormFactor,
    });

    return res.status(200).json(outcome);
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      error: error.message || "Unable to initiate login session",
      ...(error.code ? { code: error.code } : {}),
    });
  }
};

export const verifyChromeSessionOtpController = async (req, res) => {
  try {
    const { loginChallengeToken, otp } = req.body || {};
    const outcome = await completeChromeOtpLogin({
      req,
      loginChallengeToken,
      otp,
    });
    return res.status(200).json(outcome);
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      verified: false,
      error: error.message || "Invalid or expired Chrome verification OTP",
      ...(error.code ? { code: error.code } : {}),
    });
  }
};

export const resendChromeSessionOtpController = async (req, res) => {
  try {
    const { loginChallengeToken } = req.body || {};
    const outcome = await resendChromeOtp({ loginChallengeToken });
    return res.status(200).json(outcome);
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      error: error.message || "Unable to resend Chrome verification OTP",
    });
  }
};

export const logoutController = async (req, res) => {
  try {
    if (req.currentSession?.sessionId) {
      await revokeUserSession({
        userId: req.currentUser._id,
        sessionId: req.currentSession.sessionId,
        reason: "User signed out",
      });
    }
    return res.json({ loggedOut: true });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
};

export const getLoginHistoryController = async (req, res) => {
  try {
    const data = await listUserLoginHistory(
      req.currentUser._id,
      req.currentSession?.sessionId || null
    );
    return res.json(data);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
};

export const revokeSessionController = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const outcome = await revokeUserSession({
      userId: req.currentUser._id,
      sessionId,
    });
    return res.json(outcome);
  } catch (error) {
    return res.status(error.statusCode || 500).json({ error: error.message });
  }
};

export const revokeOtherSessionsController = async (req, res) => {
  try {
    const outcome = await revokeOtherUserSessions({
      userId: req.currentUser._id,
      currentSessionId: req.currentSession?.sessionId || null,
    });
    return res.json(outcome);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
};

export const signup = async (req, res) => {
  return res.json({ message: "signup ok" });
};
