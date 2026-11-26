import crypto from "crypto";
import mongoose from "mongoose";
import Otp from "../modals/Otp.js";
import { sendOtpEmail } from "./emailService.js";

const DEFAULT_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
const DEFAULT_COOLDOWN_MS = 30 * 1000; // 30 seconds between resends
const DEFAULT_WINDOW_MS = 15 * 60 * 1000; // 15-minute resend window
const MAX_RESENDS_PER_WINDOW = 3;
const MAX_VERIFY_ATTEMPTS = 5;

// Fallback in-memory hashed store used ONLY when MongoDB is not connected
const memoryOtpStore = new Map();

function getOtpSecret() {
  return process.env.JWT_SECRET || "mavix_otp_fallback_hmac_key";
}

export function generateSecureOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

export function hashOtp({ email, purpose, otp }) {
  const normalized = `${String(email).trim().toLowerCase()}:${purpose}:${String(otp).trim()}`;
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
 * Generates, hashes, rate-limits, stores, and emails a 6-digit OTP.
 * Never returns or logs the raw OTP.
 */
export async function issueOtp({
  email,
  userId = null,
  purpose = "general",
  purposeLabel = "Verification",
  expiryMs = DEFAULT_EXPIRY_MS,
  cooldownMs = DEFAULT_COOLDOWN_MS,
  maxResends = MAX_RESENDS_PER_WINDOW,
  skipEmail = false,
}) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes("@")) {
    const err = new Error("Valid email address is required");
    err.statusCode = 400;
    throw err;
  }

  const now = Date.now();
  const key = `${normalizedEmail}:${purpose}`;

  let existing = isMongoReady()
    ? await Otp.findOne({ email: normalizedEmail, purpose })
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

    const existingWindowStartMs = new Date(existing.windowStart || now).getTime();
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
  const otpHash = hashOtp({ email: normalizedEmail, purpose, otp });
  const expiresAt = new Date(now + expiryMs);

  const recordData = {
    userId: userId || null,
    email: normalizedEmail,
    purpose,
    otpHash,
    expiresAt,
    attempts: 0,
    maxAttempts: MAX_VERIFY_ATTEMPTS,
    resendCount,
    windowStart,
    lastSentAt: new Date(now),
    used: false,
  };

  if (isMongoReady()) {
    await Otp.findOneAndUpdate(
      { email: normalizedEmail, purpose },
      { $set: recordData },
      { upsert: true, new: true }
    );
  } else {
    memoryOtpStore.set(key, recordData);
  }

  if (!skipEmail) {
    await sendOtpEmail({
      to: normalizedEmail,
      otp,
      purpose: purposeLabel,
      expiresMinutes: Math.max(1, Math.round(expiryMs / 60000)),
    });
  }

  return {
    sent: true,
    expiresAt,
    resendCount,
    maxResends,
    // Internal helper return used ONLY by test scripts when skipEmail=true;
    // route handlers MUST NOT serialize or return this.
    ...(skipEmail ? { _testOnlyOtp: otp } : {}),
  };
}

/**
 * Verifies a user-submitted OTP against its stored hash, enforcing expiry,
 * max verification attempts, and single-use consumption.
 */
export async function validateAndConsumeOtp({
  email,
  otp,
  purpose = "general",
}) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const submittedOtp = String(otp || "").trim();

  if (!normalizedEmail || !submittedOtp) {
    const err = new Error("Email and OTP are required");
    err.statusCode = 400;
    throw err;
  }

  const key = `${normalizedEmail}:${purpose}`;
  const record = isMongoReady()
    ? await Otp.findOne({ email: normalizedEmail, purpose })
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

  const candidateHash = hashOtp({
    email: normalizedEmail,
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

  // Mark as used and remove so it can never be reused
  if (isMongoReady()) {
    await Otp.updateOne({ _id: record._id }, { $set: { used: true } });
  } else {
    record.used = true;
    memoryOtpStore.set(key, record);
  }

  return { verified: true };
}

export function _clearMemoryOtpForTests(email, purpose = "general") {
  memoryOtpStore.delete(`${String(email).trim().toLowerCase()}:${purpose}`);
}
