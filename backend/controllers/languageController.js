import User from "../modals/user.js";
import {
  issueOtp,
  validateAndConsumeOtp,
} from "../services/otpService.js";
import { formatSafeUser } from "../utils/userSerializer.js";

export const SUPPORTED_LANGUAGES = ["en", "es", "hi", "pt", "zh", "fr"];

const LANGUAGE_LABELS = {
  en: "English",
  es: "Spanish",
  hi: "Hindi",
  pt: "Portuguese",
  zh: "Chinese",
  fr: "French",
};

function normalizeLanguageCode(raw) {
  const code = String(raw || "").trim().toLowerCase();
  return SUPPORTED_LANGUAGES.includes(code) ? code : null;
}

function maskPhone(phone) {
  const str = String(phone || "");
  if (str.length <= 4) return "***";
  return `${str.slice(0, 3)}****${str.slice(-3)}`;
}

function maskEmail(email) {
  const str = String(email || "");
  const [local, domain] = str.split("@");
  if (!local || !domain) return "***";
  return `${local.slice(0, Math.min(2, local.length))}***@${domain}`;
}

/**
 * POST /api/language/send-otp
 * French ("fr"): sends OTP to user's registered email address.
 * All other languages (en, es, hi, pt, zh): sends OTP to user's registered mobile number.
 */
export const sendLanguageOtp = async (req, res) => {
  try {
    const user = req.currentUser;
    const language = normalizeLanguageCode(req.body?.language);

    if (!language) {
      return res.status(400).json({
        error: "Unsupported language. Supported: en, es, hi, pt, zh, fr",
        message: "Unsupported language selected",
      });
    }

    if ((user.preferredLanguage || "en") === language) {
      return res.status(400).json({
        error: `${LANGUAGE_LABELS[language]} is already your active language.`,
        message: `${LANGUAGE_LABELS[language]} is already your active language.`,
      });
    }

    if (language === "fr") {
      if (!user.email) {
        return res.status(400).json({
          code: "EMAIL_MISSING",
          error: "A registered email address is required to switch to French.",
          message: "A registered email address is required to switch to French.",
        });
      }

      const result = await issueOtp({
        channel: "email",
        target: user.email,
        userId: user._id,
        purpose: "language",
        purposeLabel: "Language Change (French)",
        metadata: { language },
        expiryMs: 5 * 60 * 1000,
      });

      return res.json({
        sent: true,
        channel: "email",
        language,
        maskedTarget: maskEmail(user.email),
        expiresAt: result.expiresAt,
        message: "OTP sent to your registered email address",
      });
    }

    // All non-French languages require registered + verified mobile number
    if (!user.phone) {
      return res.status(400).json({
        code: "PHONE_MISSING",
        error:
          "A registered mobile number is required to switch to this language. Please add your mobile number in Profile Settings.",
        message:
          "A registered mobile number is required to switch to this language.",
      });
    }

    if (!user.phoneVerified) {
      return res.status(400).json({
        code: "PHONE_UNVERIFIED",
        error:
          "Your registered mobile number is unverified. Please verify your mobile number first.",
        message:
          "Your registered mobile number is unverified. Please verify your mobile number first.",
      });
    }

    const result = await issueOtp({
      channel: "sms",
      target: user.phone,
      userId: user._id,
      purpose: "language",
      purposeLabel: `Language Change (${LANGUAGE_LABELS[language]})`,
      metadata: { language },
      expiryMs: 5 * 60 * 1000,
    });

    return res.json({
      sent: true,
      channel: "sms",
      language,
      maskedTarget: maskPhone(user.phone),
      expiresAt: result.expiresAt,
      message: "OTP sent to your registered mobile number",
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      ...(error.code ? { code: error.code } : {}),
      error: error.message || "Failed to send language OTP",
      message: error.message || "Failed to send language OTP",
    });
  }
};

/**
 * POST /api/language/verify-otp
 * Verifies the channel-bound OTP and updates `User.preferredLanguage` ONLY after verification succeeds.
 */
export const verifyLanguageOtp = async (req, res) => {
  try {
    const user = req.currentUser;
    const language = normalizeLanguageCode(req.body?.language);
    const otp = String(req.body?.otp || "").trim();

    if (!language) {
      return res.status(400).json({
        verified: false,
        error: "Valid target language is required",
        message: "Valid target language is required",
      });
    }

    const channel = language === "fr" ? "email" : "sms";
    const target = language === "fr" ? user.email : user.phone;

    if (!target) {
      return res.status(400).json({
        verified: false,
        error:
          channel === "email"
            ? "Registered email address is missing"
            : "Registered mobile number is missing",
      });
    }

    await validateAndConsumeOtp({
      channel,
      target,
      otp,
      purpose: "language",
      expectedMetadata: { language },
    });

    const updatedUser = await User.findByIdAndUpdate(
      user._id,
      { $set: { preferredLanguage: language } },
      { new: true }
    ).select("-password");

    return res.json({
      verified: true,
      message: "OTP verified",
      language,
      user: formatSafeUser(updatedUser),
    });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      verified: false,
      error: error.message || "Invalid or expired OTP",
      message: error.message || "Invalid or expired OTP",
    });
  }
};
