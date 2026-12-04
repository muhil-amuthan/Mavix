import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

import {
  getIstDateKey,
  isWithinPaymentWindow,
  isWithinMobileLoginWindow,
  isWithinAudioUploadWindow,
} from "../utils/istTime.js";
import { parseClientEnvironment } from "../utils/userAgentParser.js";
import { generatePassword } from "../utils/passwordGenerator.js";
import {
  inspectAudioBuffer,
  MAX_AUDIO_DURATION_SECONDS,
  MAX_AUDIO_SIZE_BYTES,
} from "../utils/audioInspector.js";
import {
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  buildInvoiceNumber,
} from "../services/paymentService.js";
import {
  FREE_SUBSCRIPTION_PLAN,
  DEFAULT_SUBSCRIPTION_PLANS,
} from "../services/planService.js";
import { generateInvoice } from "../utils/invoiceGenerator.js";
import { buildSubscriptionInvoiceEmail } from "../utils/emailTemplates.js";
import {
  issueOtp,
  validateAndConsumeOtp,
  createScopedVerificationToken,
  verifyScopedVerificationToken,
  _clearMemoryOtpForTests,
} from "../services/otpService.js";
import { MEDIA_RULES, validateMediaFile } from "../services/mediaService.js";
import paymentTimeCheck from "../middlewares/paymentTimecheck.js";
import {
  sendLanguageOtp,
  verifyLanguageOtp,
} from "../controllers/languageController.js";
import {
  requestForgotPasswordOtp,
  generateSecureLettersPassword,
} from "../controllers/authController.js";
import User from "../modals/user.js";
import {
  getEmailTransportInfo,
  isMailerConfigured,
} from "../config/mailer.js";
import { sendMail } from "../services/emailService.js";

function istDate(isoTimePart) {
  // Construct exact Asia/Kolkata instant using +05:30 offset
  return new Date(`2026-12-02T${isoTimePart}+05:30`);
}

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(k, v) {
      this.headers[k] = v;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
  };
}

/* ============================================================================
   FEATURE 1: SUBSCRIPTION PLANS, TIME WINDOW, SIGNATURES & INVOICE
   ============================================================================ */
test("Feature 1: Four subscription plans & limits match specification", () => {
  assert.equal(FREE_SUBSCRIPTION_PLAN.priceInr, 0);
  assert.equal(FREE_SUBSCRIPTION_PLAN.tweetLimit, 1);

  assert.equal(DEFAULT_SUBSCRIPTION_PLANS.BRONZE.priceInr, 100);
  assert.equal(DEFAULT_SUBSCRIPTION_PLANS.BRONZE.tweetLimit, 3);

  assert.equal(DEFAULT_SUBSCRIPTION_PLANS.SILVER.priceInr, 300);
  assert.equal(DEFAULT_SUBSCRIPTION_PLANS.SILVER.tweetLimit, 5);

  assert.equal(DEFAULT_SUBSCRIPTION_PLANS.GOLD.priceInr, 1000);
  assert.equal(DEFAULT_SUBSCRIPTION_PLANS.GOLD.tweetLimit, -1);
});

test("Feature 1: Payment time restriction strictly enforces 10:00 AM - 11:00 AM IST", () => {
  assert.equal(isWithinPaymentWindow(istDate("09:59:59")), false);
  assert.equal(isWithinPaymentWindow(istDate("10:00:00")), true);
  assert.equal(isWithinPaymentWindow(istDate("10:30:00")), true);
  assert.equal(isWithinPaymentWindow(istDate("10:59:59")), true);
  assert.equal(isWithinPaymentWindow(istDate("11:00:00")), false);
  assert.equal(isWithinPaymentWindow(istDate("14:30:00")), false);
});

test("Feature 1: Razorpay payment & webhook HMAC-SHA256 signature verification", () => {
  const secret = "test_rzp_secret_12345";
  const orderId = "order_Test123";
  const paymentId = "pay_Test456";
  const validSig = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  assert.equal(
    verifyRazorpayPaymentSignature({
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: validSig,
      secret,
    }),
    true
  );

  assert.equal(
    verifyRazorpayPaymentSignature({
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: "tampered_signature",
      secret,
    }),
    false
  );

  const rawBody = Buffer.from(JSON.stringify({ event: "payment.captured" }));
  const whSecret = "wh_test_secret";
  const whSig = crypto.createHmac("sha256", whSecret).update(rawBody).digest("hex");
  assert.equal(
    verifyRazorpayWebhookSignature({ rawBody, signature: whSig, webhookSecret: whSecret }),
    true
  );
  assert.equal(
    verifyRazorpayWebhookSignature({ rawBody, signature: "bad", webhookSecret: whSecret }),
    false
  );
});

test("Feature 1: PDF invoice generation & email invoice template contain all required details", async () => {
  const invoiceNumber = buildInvoiceNumber("order_ABC12345");
  const filePath = await generateInvoice({
    invoiceNumber,
    user: {
      displayName: "Aarav Kumar",
      username: "aarav_dev",
      email: "aarav@example.com",
      phone: "+919876543210",
    },
    userId: "66f000000000000000000001",
    plan: "SILVER",
    amountInr: 300,
    razorpayOrderId: "order_ABC12345",
    razorpayPaymentId: "pay_XYZ98765",
    paymentDate: istDate("10:15:00"),
    startDate: istDate("10:15:00"),
    endDate: new Date("2027-01-01T10:15:00+05:30"),
    tweetLimit: 5,
  });

  assert.equal(fs.existsSync(filePath), true);
  const stat = fs.statSync(filePath);
  assert.ok(stat.size > 500, "Generated PDF should be non-empty");
  fs.unlinkSync(filePath);

  const mail = buildSubscriptionInvoiceEmail({
    plan: "Silver",
    invoiceNumber,
    customerName: "Aarav Kumar",
    customerEmail: "aarav@example.com",
    username: "aarav_dev",
    amountInr: 300,
    transactionId: "pay_XYZ98765",
    orderId: "order_ABC12345",
    paymentDateText: "02 Dec 2026, 10:15:00 AM IST",
    renewalDateText: "01 Jan 2027, 10:15:00 AM IST",
    tweetLimitText: "5 tweets / month",
  });
  assert.ok(mail.text.includes("Aarav Kumar"));
  assert.ok(mail.text.includes("pay_XYZ98765"));
  assert.ok(mail.text.includes("INR 300"));
  assert.ok(mail.text.includes("Silver"));
  assert.ok(mail.text.includes(invoiceNumber));
});

test("Feature 1: paymentTimeCheck middleware runs without env bypass flag", () => {
  delete process.env.ENFORCE_PAYMENT_TIME_WINDOW;
  const req = {};
  const res = createMockRes();
  let nextCalled = false;
  paymentTimeCheck(req, res, () => {
    nextCalled = true;
  });
  if (isWithinPaymentWindow(new Date())) {
    assert.equal(nextCalled, true);
  } else {
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, "PAYMENT_WINDOW_CLOSED");
  }
});

/* ============================================================================
   FEATURE 2: FORGOT PASSWORD & LETTERS-ONLY PASSWORD GENERATOR
   ============================================================================ */
test("Feature 2: Password generator produces uppercase & lowercase English letters ONLY", () => {
  for (let i = 0; i < 100; i++) {
    const pw = generatePassword(16);
    assert.equal(pw.length, 16);
    assert.match(pw, /^[A-Za-z]+$/);
    assert.match(pw, /[A-Z]/);
    assert.match(pw, /[a-z]/);
    assert.doesNotMatch(pw, /[0-9]/);
    assert.doesNotMatch(pw, /[^A-Za-z]/);
  }

  const req = { body: { length: 14 } };
  const res = createMockRes();
  generateSecureLettersPassword(req, res);
  assert.equal(res.body.password.length, 14);
  assert.match(res.body.password, /^[A-Za-z]+$/);
});

test("Feature 2: Forgot password enforces exact daily limit warning & generic non-enumeration", async () => {
  const originalFindOne = User.findOne;
  try {
    // 1. Unknown user -> generic 200 response (no account enumeration)
    User.findOne = async () => null;
    const reqMissing = { body: { identifier: "nobody@example.com" } };
    const resMissing = createMockRes();
    await requestForgotPasswordOtp(reqMissing, resMissing);
    assert.equal(resMissing.statusCode, 200);
    assert.equal(resMissing.body.requested, true);
    assert.ok(!/not found/i.test(resMissing.body.message));

    // 2. Existing user who already requested today -> exact warning string
    const todayKey = getIstDateKey(new Date());
    User.findOne = async () => ({
      _id: "u1",
      email: "user@example.com",
      lastPasswordResetDateKey: todayKey,
      lastPasswordResetRequest: new Date(),
    });
    const reqRepeat = { body: { identifier: "user@example.com" } };
    const resRepeat = createMockRes();
    await requestForgotPasswordOtp(reqRepeat, resRepeat);
    assert.equal(resRepeat.statusCode, 429);
    assert.equal(
      resRepeat.body.message,
      "You can use this option only one time per day."
    );
  } finally {
    User.findOne = originalFindOne;
  }
});

test("Feature 2 & 6: OTP expiry, attempt limits, and single-use consumption", async () => {
  const target = "otptest@example.com";
  const purpose = "unit-test";
  _clearMemoryOtpForTests(target, purpose, "email");

  const issued = await issueOtp({
    channel: "email",
    target,
    purpose,
    skipDelivery: true,
    expiryMs: 60_000,
    cooldownMs: 0,
    maxAttempts: 3,
  });

  // 2 wrong attempts fail with attempt countdown
  await assert.rejects(
    () => validateAndConsumeOtp({ channel: "email", target, otp: "000000", purpose }),
    /2 attempts remaining/
  );
  await assert.rejects(
    () => validateAndConsumeOtp({ channel: "email", target, otp: "000000", purpose }),
    /1 attempt remaining/
  );
  // 3rd wrong attempt locks out
  await assert.rejects(
    () => validateAndConsumeOtp({ channel: "email", target, otp: "000000", purpose }),
    /Maximum verification attempts exceeded/
  );

  // Re-issue and verify valid OTP works once and cannot be reused
  const fresh = await issueOtp({
    channel: "email",
    target,
    purpose,
    skipDelivery: true,
    expiryMs: 60_000,
    cooldownMs: 0,
  });
  const ok = await validateAndConsumeOtp({
    channel: "email",
    target,
    otp: fresh._testOnlyOtp,
    purpose,
  });
  assert.equal(ok.verified, true);
  await assert.rejects(
    () =>
      validateAndConsumeOtp({
        channel: "email",
        target,
        otp: fresh._testOnlyOtp,
        purpose,
      }),
    /Invalid, expired, or already used OTP/
  );

  // Expired OTP rejected
  const expired = await issueOtp({
    channel: "email",
    target,
    purpose,
    skipDelivery: true,
    expiryMs: -1000,
    cooldownMs: 0,
  });
  await assert.rejects(
    () =>
      validateAndConsumeOtp({
        channel: "email",
        target,
        otp: expired._testOnlyOtp,
        purpose,
      }),
    /expired/i
  );

  _clearMemoryOtpForTests(target, purpose, "email");
});

/* ============================================================================
   FEATURE 3: UA PARSING, CHROME VS EDGE, AND MOBILE LOGIN TIME WINDOW
   ============================================================================ */
test("Feature 3: Distinguishes Chrome vs Microsoft Edge and Desktop/Laptop/Mobile reliably", () => {
  const chromeWin = parseClientEnvironment({
    headers: {
      "user-agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.85 Safari/537.36",
      "x-forwarded-for": "203.0.113.5, 10.0.0.1",
    },
  });
  assert.equal(chromeWin.browser, "Google Chrome");
  assert.equal(chromeWin.browserVersion, "131.0.6778.85");
  assert.equal(chromeWin.os, "Windows");
  assert.equal(chromeWin.deviceCategory, "Desktop");
  assert.equal(chromeWin.isChrome, true);
  assert.equal(chromeWin.isMicrosoftEdge, false);
  assert.equal(chromeWin.ipAddress, "203.0.113.5");

  const edgeWin = parseClientEnvironment({
    headers: {
      "user-agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70",
    },
  });
  assert.equal(edgeWin.browser, "Microsoft Edge");
  assert.equal(edgeWin.browserVersion, "131.0.2903.70");
  assert.equal(edgeWin.isMicrosoftEdge, true);
  assert.equal(edgeWin.isChrome, false);

  const mobileAndroid = parseClientEnvironment(
    {
      headers: {
        "user-agent":
          "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
      },
    },
    { hardwareFormFactor: "Laptop" } // Client hint MUST NOT downgrade Mobile!
  );
  assert.equal(mobileAndroid.deviceCategory, "Mobile");
  assert.equal(mobileAndroid.isMobile, true);
  assert.equal(mobileAndroid.os, "Android 14");

  const chromebook = parseClientEnvironment({
    headers: {
      "user-agent":
        "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    },
  });
  assert.equal(chromebook.deviceCategory, "Laptop");
  assert.equal(chromebook.os, "ChromeOS");
});

test("Feature 3: Mobile login time restriction enforces 10:00 AM - 1:00 PM IST", () => {
  assert.equal(isWithinMobileLoginWindow(istDate("09:59:59")), false);
  assert.equal(isWithinMobileLoginWindow(istDate("10:00:00")), true);
  assert.equal(isWithinMobileLoginWindow(istDate("12:59:59")), true);
  assert.equal(isWithinMobileLoginWindow(istDate("13:00:00")), false);
  assert.equal(isWithinMobileLoginWindow(istDate("21:00:00")), false);
});

/* ============================================================================
   FEATURE 4: AUDIO VALIDATION (FORMAT, 5 MIN, 100 MB, 2 PM - 7 PM IST, OTP)
   ============================================================================ */
function buildWavBuffer(durationSeconds, sampleRate = 8000, channels = 1, bits = 8) {
  const byteRate = (sampleRate * channels * bits) / 8;
  const dataSize = Math.round(durationSeconds * byteRate);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE((channels * bits) / 8, 32);
  header.writeUInt16LE(bits, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(dataSize, 40);
  return header;
}

test("Feature 4: Audio inspector validates magic bytes, duration <= 300s, and 100 MB cap", () => {
  assert.equal(MAX_AUDIO_SIZE_BYTES, 100 * 1024 * 1024);
  assert.equal(MEDIA_RULES.audio.maxBytes, 100 * 1024 * 1024);
  assert.equal(MAX_AUDIO_DURATION_SECONDS, 300);

  // Valid 60s WAV header
  const wav60 = buildWavBuffer(60);
  const res60 = inspectAudioBuffer(wav60);
  assert.equal(res60.format, "wav");
  assert.equal(Math.round(res60.durationSeconds), 60);

  // Over 5 minutes (301s WAV) rejected
  const wav301 = buildWavBuffer(301);
  assert.throws(() => inspectAudioBuffer(wav301), /exceeds.*5 minutes/i);

  // Renamed text file pretending to be audio/mpeg rejected
  const fakeMp3 = Buffer.from("Hello world, this is plain text pretending to be MP3");
  assert.throws(() => inspectAudioBuffer(fakeMp3), /Invalid audio file content/i);

  // File size > 100 MB rejected
  assert.throws(
    () =>
      validateMediaFile(
        {
          buffer: Buffer.from([1, 2, 3]),
          mimetype: "audio/mpeg",
          size: 101 * 1024 * 1024,
        },
        "audio"
      ),
    /100 MB/
  );
});

test("Feature 4: Audio upload time restriction enforces 2:00 PM - 7:00 PM IST", () => {
  assert.equal(isWithinAudioUploadWindow(istDate("13:59:59")), false);
  assert.equal(isWithinAudioUploadWindow(istDate("14:00:00")), true);
  assert.equal(isWithinAudioUploadWindow(istDate("18:59:59")), true);
  assert.equal(isWithinAudioUploadWindow(istDate("19:00:00")), false);
});

test("Feature 4: Scoped audio OTP token rejects missing/other-user tokens", () => {
  const token = createScopedVerificationToken({
    userId: "user_1",
    purpose: "audio-tweet",
  });
  const ok = verifyScopedVerificationToken(token, {
    userId: "user_1",
    purpose: "audio-tweet",
  });
  assert.equal(ok.sub, "user_1");

  assert.throws(
    () =>
      verifyScopedVerificationToken(token, {
        userId: "user_2",
        purpose: "audio-tweet",
      }),
    /does not belong/i
  );
  assert.throws(
    () => verifyScopedVerificationToken("", { userId: "user_1", purpose: "audio-tweet" }),
    /required/i
  );
});

/* ============================================================================
   FEATURE 6: LANGUAGE SWITCH VERIFICATION & 6 LOCALE COMPLETENESS
   ============================================================================ */
test("Feature 6: Missing/unverified phone gracefully blocked for non-French; French uses email", async () => {
  // Missing phone when requesting Spanish
  const reqMissingPhone = {
    currentUser: { _id: "u1", email: "a@b.com", phone: "", phoneVerified: false, preferredLanguage: "en" },
    body: { language: "es" },
  };
  const resMissingPhone = createMockRes();
  await sendLanguageOtp(reqMissingPhone, resMissingPhone);
  assert.equal(resMissingPhone.statusCode, 400);
  assert.equal(resMissingPhone.body.code, "PHONE_MISSING");

  // Unverified phone when requesting Hindi
  const reqUnverifiedPhone = {
    currentUser: { _id: "u1", email: "a@b.com", phone: "+919876543210", phoneVerified: false, preferredLanguage: "en" },
    body: { language: "hi" },
  };
  const resUnverifiedPhone = createMockRes();
  await sendLanguageOtp(reqUnverifiedPhone, resUnverifiedPhone);
  assert.equal(resUnverifiedPhone.statusCode, 400);
  assert.equal(resUnverifiedPhone.body.code, "PHONE_UNVERIFIED");

  // Wrong OTP does NOT change user language
  const targetEmail = "fr_test@example.com";
  _clearMemoryOtpForTests(targetEmail, "language", "email");
  await issueOtp({
    channel: "email",
    target: targetEmail,
    purpose: "language",
    metadata: { language: "fr" },
    skipDelivery: true,
    cooldownMs: 0,
  });

  const reqBadVerify = {
    currentUser: { _id: "u1", email: targetEmail, preferredLanguage: "en" },
    body: { language: "fr", otp: "999999" },
  };
  const resBadVerify = createMockRes();
  await verifyLanguageOtp(reqBadVerify, resBadVerify);
  assert.equal(resBadVerify.statusCode, 400);
  assert.equal(resBadVerify.body.verified, false);
  _clearMemoryOtpForTests(targetEmail, "language", "email");
});

test("Feature 6: All 6 frontend locale files share complete identical translation keys", () => {
  const localesDir = path.resolve("../twitter/src/locales");
  const codes = ["en", "es", "hi", "pt", "zh", "fr"];

  function flattenKeys(obj, prefix = "") {
    const keys = [];
    for (const [k, v] of Object.entries(obj)) {
      const next = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === "object" && !Array.isArray(v)) {
        keys.push(...flattenKeys(v, next));
      } else {
        keys.push(next);
      }
    }
    return keys.sort();
  }

  const base = JSON.parse(
    fs.readFileSync(path.join(localesDir, "en.json"), "utf8")
  );
  const baseKeys = flattenKeys(base);
  assert.ok(baseKeys.length > 80, "Expected comprehensive locale dictionary");

  for (const code of codes) {
    const data = JSON.parse(
      fs.readFileSync(path.join(localesDir, `${code}.json`), "utf8")
    );
    const keys = flattenKeys(data);
    assert.deepEqual(
      keys,
      baseKeys,
      `Locale ${code}.json keys must match en.json`
    );
    assert.equal(
      data.forgotPassword.dailyLimitWarning,
      "You can use this option only one time per day."
    );
  }
});

test("Auth/Email: HTTPS email API transport (Brevo/Webhook) is detected and used over blocked SMTP", async () => {
  const prevEnv = {
    BREVO_API_KEY: process.env.BREVO_API_KEY,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    SENDGRID_API_KEY: process.env.SENDGRID_API_KEY,
    EMAIL_WEBHOOK_URL: process.env.EMAIL_WEBHOOK_URL,
    EMAIL_FROM: process.env.EMAIL_FROM,
    EMAIL_USER: process.env.EMAIL_USER,
    EMAIL_PASS: process.env.EMAIL_PASS,
  };
  const prevFetch = globalThis.fetch;

  try {
    process.env.BREVO_API_KEY = "xkeysib-test-123";
    process.env.EMAIL_FROM = "noreply@mavix.test";
    delete process.env.RESEND_API_KEY;
    delete process.env.SENDGRID_API_KEY;
    delete process.env.EMAIL_WEBHOOK_URL;

    const info = getEmailTransportInfo();
    assert.equal(info.configured, true);
    assert.equal(info.hasHttpProvider, true);
    assert.equal(info.mode, "brevo");
    assert.equal(isMailerConfigured(), true);

    let capturedUrl = "";
    let capturedBody = null;
    globalThis.fetch = async (url, opts) => {
      capturedUrl = url;
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 201,
        json: async () => ({ messageId: "msg-123" }),
      };
    };

    const result = await sendMail({
      to: "user@example.com",
      subject: "Mavix Verification Code",
      text: "Your code is 123456",
      html: "<p>Your code is <strong>123456</strong></p>",
    });

    assert.equal(capturedUrl, "https://api.brevo.com/v3/smtp/email");
    assert.equal(capturedBody.sender.email, "noreply@mavix.test");
    assert.equal(capturedBody.to[0].email, "user@example.com");
    assert.equal(result.messageId, "msg-123");
  } finally {
    globalThis.fetch = prevFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
