import crypto from "crypto";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import Otp from "../modals/Otp.js";
import { sendOtpEmail } from "./emailService.js";
import { sendSmsOtp, isSmsConfigured } from "./smsService.js";
import { isMailerConfigured } from "../config/mailer.js";

const DEFAULT_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
const DEFAULT_COOLDOWN_MS = 30 * 1000; // 30 seconds between resends
const DEFAULT_WINDOW_MS = 15 * 60 * 1000; // 15-minute resend window
const MAX_RESENDS_PER_WINDOW = 3;
const MAX_VERIFY_ATTEMPTS = 5;

// Fallback in-memory hashed store used ONLY when MongoDB is disconnected (e.g. unit tests)
const memoryOtpStore = new Map();

function getOtpSecret() {
  return process.env.JWT_SECRET || "mavix_otp_fallback_hmac_key";
}

export function generateSecureOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

export function normalizeTarget({ channel = "email", target, email, phone }) {
  const raw = target ?? (channel === "sms" ? phone : email);
  const str = String(raw || "").trim();
  return channel === "email" ? str.toLowerCase() : str;
}

export function hashOtp({ channel = "email", target, email, purpose, otp }) {
  const effectiveTarget = normalizeTarget({ channel, target, email });
  const normalized = `${channel}:${effectiveTarget}:${purpose}:${String(otp).trim()}`;
  return crypto
    .createHmac("sha256", getOtpSecret())
    .update(normalized)
    .digest("hex");
}

function timingSafeHexEqual(hexA, hexB) {
  if (!hexA || !hexB || hexA.length !== hexB.length) return false;
  return crypto.timingSafeEqual(
    Buffer.from(hexA, "hex"),
    Buffer.from(hexB, "hex")
  );
}

function isMongoReady() {
  return mongoose.connection.readyState === 1;
}

/**
 * Issues a short-lived signed verification token after an OTP succeeds
 * (e.g., unlocking audio upload or sensitive actions).
 */
export function createScopedVerificationToken({
  userId,
  purpose,
  expiresIn = "15m",
  extra = {},
}) {
  return jwt.sign(
    {
      sub: String(userId),
      purpose,
      jti: crypto.randomUUID(),
      ...extra,
    },
    getOtpSecret(),
    { expiresIn }
  );
}

export function verifyScopedVerificationToken(
  token,
  { userId, purpose } = {}
) {
  if (!token || typeof token !== "string") {
    const err = new Error("Verification token is required");
    err.statusCode = 403;
    throw err;
  }

  let payload;
  try {
    payload = jwt.verify(token.trim(), getOtpSecret());
  } catch {
    const err = new Error("Invalid or expired verification token");
    err.statusCode = 403;
    throw err;
  }

  if (purpose && payload.purpose !== purpose) {
    const err = new Error("Verification token purpose mismatch");
    err.statusCode = 403;
    throw err;
  }

  if (userId && String(payload.sub) !== String(userId)) {
    const err = new Error("Verification token does not belong to current user");
    err.statusCode = 403;
    throw err;
  }

  return payload;
}

/**
 * Generates, hashes, rate-limits, stores, and delivers a 6-digit OTP via email or SMS.
 * Never returns or logs the raw OTP.
 */
export async function issueOtp({
  channel = "email",
  target,
  email,
  phone,
  userId = null,
  purpose = "general",
  purposeLabel = "Verification",
  metadata = {},
  expiryMs = DEFAULT_EXPIRY_MS,
  cooldownMs = DEFAULT_COOLDOWN_MS,
  maxResends = MAX_RESENDS_PER_WINDOW,
  maxAttempts = MAX_VERIFY_ATTEMPTS,
  skipEmail = false,
  skipDelivery = false,
}) {
  const effectiveChannel = channel === "sms" ? "sms" : "email";
  const normalizedTarget = normalizeTarget({
    channel: effectiveChannel,
    target,
    email,
    phone,
  });

  if (effectiveChannel === "email") {
    if (!normalizedTarget || !normalizedTarget.includes("@")) {
      const err = new Error("Valid email address is required");
      err.statusCode = 400;
      throw err;
    }
  } else {
    if (!normalizedTarget || normalizedTarget.length < 7) {
      const err = new Error("Valid mobile number is required");
      err.statusCode = 400;
      throw err;
    }
  }

  const shouldSkipDelivery = Boolean(skipDelivery || skipEmail);

  // Check transport configuration BEFORE writing record or consuming rate-limit quota
  if (!shouldSkipDelivery) {
    if (effectiveChannel === "email" && !isMailerConfigured()) {
      const err = new Error(
        "Email OTP service is not configured on the server. Configure BREVO_API_KEY, RESEND_API_KEY, SENDGRID_API_KEY, EMAIL_WEBHOOK_URL, or SMTP (EMAIL_USER/EMAIL_PASS)."
      );
      err.statusCode = 503;
      err.code = "EMAIL_NOT_CONFIGURED";
      throw err;
    }
    if (effectiveChannel === "sms" && !isSmsConfigured()) {
      const err = new Error(
        "SMS delivery service is not configured. Configure TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_PHONE_NUMBER in backend/.env."
      );
      err.statusCode = 503;
      err.code = "SMS_NOT_CONFIGURED";
      throw err;
    }
  }

  const now = Date.now();
  const key = `${effectiveChannel}:${normalizedTarget}:${purpose}`;

  let existing = isMongoReady()
    ? await Otp.findOne({
        channel: effectiveChannel,
        target: normalizedTarget,
        purpose,
      })
    : memoryOtpStore.get(key) || null;

  let resendCount = 1;
  let windowStart = new Date(now);

  if (existing) {
    const lastSentMs = new Date(existing.lastSentAt).getTime();
    if (now - lastSentMs < cooldownMs) {
      const waitSec = Math.ceil((cooldownMs - (now - lastSentMs)) / 1000);
      const err = new Error(
        `Please wait ${waitSec}s before requesting another OTP`
      );
      err.statusCode = 429;
      throw err;
    }

    const existingWindowStartMs = new Date(
      existing.windowStart || now
    ).getTime();
    if (now - existingWindowStartMs < DEFAULT_WINDOW_MS) {
      if ((existing.resendCount || 1) >= maxResends) {
        const err = new Error(
          "Too many OTP requests. Please try again in 15 minutes."
        );
        err.statusCode = 429;
        throw err;
      }
      resendCount = (existing.resendCount || 1) + 1;
      windowStart = new Date(existingWindowStartMs);
    }
  }

  const otp = generateSecureOtp();
  const otpHash = hashOtp({
    channel: effectiveChannel,
    target: normalizedTarget,
    purpose,
    otp,
  });
  const expiresAt = new Date(now + expiryMs);

  const recordData = {
    userId: userId || null,
    channel: effectiveChannel,
    target: normalizedTarget,
    email: effectiveChannel === "email" ? normalizedTarget : null,
    purpose,
    metadata: metadata || {},
    otpHash,
    expiresAt,
    attempts: 0,
    maxAttempts,
    resendCount,
    windowStart,
    lastSentAt: new Date(now),
    used: false,
  };

  if (isMongoReady()) {
    await Otp.findOneAndUpdate(
      { channel: effectiveChannel, target: normalizedTarget, purpose },
      { $set: recordData },
      { upsert: true, new: true }
    );
  } else {
    memoryOtpStore.set(key, recordData);
  }

  if (!shouldSkipDelivery) {
    const expiresMinutes = Math.max(1, Math.round(expiryMs / 60000));
    try {
      if (effectiveChannel === "email") {
        await sendOtpEmail({
          to: normalizedTarget,
          otp,
          purpose: purposeLabel,
          expiresMinutes,
        });
      } else {
        await sendSmsOtp({
          to: normalizedTarget,
          otp,
          purpose: purposeLabel,
          expiresMinutes,
        });
      }
    } catch (deliveryErr) {
      // Roll back stored OTP if external delivery failed so retry quota isn't wasted
      if (isMongoReady()) {
        await Otp.deleteOne({
          channel: effectiveChannel,
          target: normalizedTarget,
          purpose,
        }).catch(() => {});
      } else {
        memoryOtpStore.delete(key);
      }
      throw deliveryErr;
    }
  }

  return {
    sent: true,
    channel: effectiveChannel,
    expiresAt,
    resendCount,
    maxResends,
    ...(shouldSkipDelivery ? { _testOnlyOtp: otp } : {}),
  };
}

/**
 * Verifies a user-submitted OTP against its stored hash, enforcing expiry,
 * max verification attempts, metadata constraints, and single-use consumption.
 */
export async function validateAndConsumeOtp({
  channel = "email",
  target,
  email,
  phone,
  otp,
  purpose = "general",
  expectedMetadata = null,
}) {
  const effectiveChannel = channel === "sms" ? "sms" : "email";
  const normalizedTarget = normalizeTarget({
    channel: effectiveChannel,
    target,
    email,
    phone,
  });
  const submittedOtp = String(otp || "").trim();

  if (!normalizedTarget || !submittedOtp) {
    const err = new Error("Verification target and OTP are required");
    err.statusCode = 400;
    throw err;
  }

  const key = `${effectiveChannel}:${normalizedTarget}:${purpose}`;
  const record = isMongoReady()
    ? await Otp.findOne({
        channel: effectiveChannel,
        target: normalizedTarget,
        purpose,
      })
    : memoryOtpStore.get(key) || null;

  if (!record || record.used) {
    const err = new Error("Invalid, expired, or already used OTP");
    err.statusCode = 400;
    throw err;
  }

  if (new Date(record.expiresAt).getTime() < Date.now()) {
    if (isMongoReady()) {
      await Otp.deleteOne({ _id: record._id });
    } else {
      memoryOtpStore.delete(key);
    }
    const err = new Error("OTP has expired. Please request a new one.");
    err.statusCode = 400;
    throw err;
  }

  if ((record.attempts || 0) >= (record.maxAttempts || MAX_VERIFY_ATTEMPTS)) {
    const err = new Error(
      "Maximum verification attempts exceeded. Request a new OTP."
    );
    err.statusCode = 429;
    throw err;
  }

  if (expectedMetadata && typeof expectedMetadata === "object") {
    for (const [metaKey, metaVal] of Object.entries(expectedMetadata)) {
      if (record.metadata?.[metaKey] !== metaVal) {
        const err = new Error("OTP verification context mismatch. Request a new OTP.");
        err.statusCode = 400;
        throw err;
      }
    }
  }

  const candidateHash = hashOtp({
    channel: effectiveChannel,
    target: normalizedTarget,
    purpose,
    otp: submittedOtp,
  });

  if (!timingSafeHexEqual(record.otpHash, candidateHash)) {
    const nextAttempts = (record.attempts || 0) + 1;
    const maxAttempts = record.maxAttempts || MAX_VERIFY_ATTEMPTS;

    if (isMongoReady()) {
      await Otp.updateOne(
        { _id: record._id },
        {
          $set: {
            attempts: nextAttempts,
            ...(nextAttempts >= maxAttempts ? { used: true } : {}),
          },
        }
      );
    } else {
      record.attempts = nextAttempts;
      if (nextAttempts >= maxAttempts) record.used = true;
      memoryOtpStore.set(key, record);
    }

    if (nextAttempts >= maxAttempts) {
      const err = new Error(
        "Maximum verification attempts exceeded. Request a new OTP."
      );
      err.statusCode = 429;
      throw err;
    }

    const remaining = maxAttempts - nextAttempts;
    const err = new Error(
      `Invalid OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
    );
    err.statusCode = 400;
    throw err;
  }

  // Mark as used so it can never be reused
  if (isMongoReady()) {
    await Otp.updateOne({ _id: record._id }, { $set: { used: true } });
  } else {
    record.used = true;
    memoryOtpStore.set(key, record);
  }

  return {
    verified: true,
    channel: effectiveChannel,
    metadata: record.metadata || {},
  };
}

export function _clearMemoryOtpForTests(target, purpose = "general", channel = "email") {
  const normalizedTarget = normalizeTarget({ channel, target });
  memoryOtpStore.delete(`${channel}:${normalizedTarget}:${purpose}`);
}
