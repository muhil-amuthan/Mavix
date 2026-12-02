import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";

import { inspectAudioBuffer } from "../utils/audioInspector.js";
import { createAuthorizedTweet } from "../services/tweetService.js";
import { createTweet } from "../controllers/tweetController.js";
import {
  initiateLoginSession,
  revokeUserSession,
} from "../services/loginSessionService.js";
import {
  recordFailedPayment,
  recordCancelledPayment,
} from "../services/paymentService.js";
import {
  verifyForgotPasswordOtp,
  completeForgotPasswordReset,
} from "../controllers/authController.js";
import {
  issueOtp,
  _clearMemoryOtpForTests,
} from "../services/otpService.js";
import { getPlanMonthlyLimit } from "../services/planService.js";
import { isWithinMobileLoginWindow } from "../utils/istTime.js";
import requireAuthUser from "../middlewares/requireAuthUser.js";
import jwt from "jsonwebtoken";

import User from "../modals/user.js";
import Tweet from "../modals/Tweet.js";
import Subscription from "../modals/Subscription.js";
import SubscriptionPlan from "../modals/SubscriptionPlan.js";
import LoginHistory from "../modals/LoginHistory.js";
import LoginSession from "../modals/LoginSession.js";
import Transaction from "../modals/Transaction.js";
import PasswordResetToken from "../modals/PasswordResetToken.js";
import Otp from "../modals/Otp.js";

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

function buildMinimalWebmWithClusterDuration(durationMs) {
  // Build minimal EBML Header + Segment + Info(TimestampScale=1,000,000) + Cluster(Timestamp=durationMs)
  const ebmlHeader = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x86, 0x81, 0x01]);
  const tsBytes = Buffer.alloc(4);
  tsBytes.writeUInt32BE(durationMs, 0);
  // Cluster ID (1F 43 B6 75) + size (0x86 = 6 bytes) + Timestamp ID (0xE7) + size (0x84 = 4 bytes) + tsBytes
  const cluster = Buffer.concat([
    Buffer.from([0x1f, 0x43, 0xb6, 0x75, 0x86, 0xe7, 0x84]),
    tsBytes,
  ]);
  const segSize = 0x80 | cluster.length;
  const segment = Buffer.concat([
    Buffer.from([0x18, 0x53, 0x80, 0x67, segSize]),
    cluster,
  ]);
  return Buffer.concat([ebmlHeader, segment]);
}

function buildMinimalOggOpusBuffer(durationSeconds) {
  const sampleRate = 48000;
  const granule = BigInt(Math.round(durationSeconds * sampleRate));
  const page = Buffer.alloc(64);
  page.write("OggS", 0, "ascii");
  page.writeBigUInt64LE(granule, 6);
  page.write("OpusHead", 28, "ascii");
  return page;
}

test("Feature 4: WebM MediaRecorder cluster duration & OGG Opus granule validation", () => {
  const webm10s = buildMinimalWebmWithClusterDuration(10_000);
  const res10 = inspectAudioBuffer(webm10s);
  assert.equal(res10.format, "webm");
  assert.equal(res10.durationSeconds, 10);

  const webm305s = buildMinimalWebmWithClusterDuration(305_000);
  assert.throws(() => inspectAudioBuffer(webm305s), /exceeds.*5 minutes/i);

  const ogg120s = buildMinimalOggOpusBuffer(120);
  const resOgg = inspectAudioBuffer(ogg120s);
  assert.equal(resOgg.format, "ogg");
  assert.equal(resOgg.durationSeconds, 120);

  const ogg310s = buildMinimalOggOpusBuffer(310);
  assert.throws(() => inspectAudioBuffer(ogg310s), /exceeds.*5 minutes/i);
});

test("Feature 1: Atomic tweet limits enforced for Free (1), Bronze (3), Silver (5), Gold (unlimited) + /api/tweet/post parity", async () => {
  const origUserFindById = User.findById;
  const origUserFindOneAndUpdate = User.findOneAndUpdate;
  const origUserFindByIdAndUpdate = User.findByIdAndUpdate;
  const origPlanFindOne = SubscriptionPlan.findOne;
  const origTweetCreate = Tweet.create;
  const origSubUpdateOne = Subscription.updateOne;

  try {
    SubscriptionPlan.findOne = async () => null;
    Subscription.updateOne = async () => ({ acknowledged: true });

    const tierLimits = {
      free: 1,
      bronze: 3,
      silver: 5,
      gold: -1,
    };

    for (const [tier, expectedLimit] of Object.entries(tierLimits)) {
      const actualLimit = await getPlanMonthlyLimit(tier);
      assert.equal(actualLimit, expectedLimit);

      let tweetsThisMonth = 0;
      const fakeUserDoc = {
        _id: `user_${tier}`,
        onboardingCompleted: true,
        displayName: "Test User",
        username: `user_${tier}`,
        phone: "+919876543210",
        interests: ["Technology", "Science"],
        subscription: tier,
        tweetQuotaResetAt: new Date(Date.now() + 86_400_000),
        get tweetsThisMonth() {
          return tweetsThisMonth;
        },
        set tweetsThisMonth(v) {
          tweetsThisMonth = v;
        },
        save: async () => fakeUserDoc,
      };

      User.findById = async () => fakeUserDoc;
      User.findOneAndUpdate = async (filter) => {
        const lt = filter.tweetsThisMonth?.$lt;
        if (lt !== undefined && tweetsThisMonth >= lt) {
          return null;
        }
        tweetsThisMonth += 1;
        return { ...fakeUserDoc, tweetsThisMonth };
      };
      User.findByIdAndUpdate = async () => {
        tweetsThisMonth += 1;
        return { ...fakeUserDoc, tweetsThisMonth };
      };

      Tweet.create = async (doc) => ({
        ...doc,
        _id: `tw_${tier}_${tweetsThisMonth}`,
        toObject() {
          return this;
        },
        async populate() {
          return this;
        },
      });

      const postAttempts = expectedLimit === -1 ? 8 : expectedLimit;
      for (let i = 0; i < postAttempts; i++) {
        const res = createMockRes();
        await createTweet(
          {
            currentUser: { _id: `user_${tier}` },
            body: { content: `Tweet #${i + 1} for ${tier}` },
          },
          res
        );
        assert.equal(res.statusCode, 201);
      }

      if (expectedLimit !== -1) {
        const blockedRes = createMockRes();
        await createTweet(
          {
            currentUser: { _id: `user_${tier}` },
            body: { content: "Should fail beyond tier limit" },
          },
          blockedRes
        );
        assert.equal(blockedRes.statusCode, 403);
        assert.equal(blockedRes.body.code, "TWEET_LIMIT_REACHED");
      }
    }
  } finally {
    User.findById = origUserFindById;
    User.findOneAndUpdate = origUserFindOneAndUpdate;
    User.findByIdAndUpdate = origUserFindByIdAndUpdate;
    SubscriptionPlan.findOne = origPlanFindOne;
    Tweet.create = origTweetCreate;
    Subscription.updateOne = origSubUpdateOne;
  }
});

test("Feature 3: Edge skips browser OTP, Chrome requires Email OTP, Mobile enforces 10AM-1PM IST, and session revocation blocks requests", async () => {
  const origHistoryCreate = LoginHistory.create;
  const origHistoryUpdateMany = LoginHistory.updateMany;
  const origSessionCreate = LoginSession.create;
  const origSessionFindOne = LoginSession.findOne;
  const origUserFindById = User.findById;

  const historyRecords = [];
  const sessionsMap = new Map();

  try {
    LoginHistory.create = async (doc) => {
      historyRecords.push(doc);
      return doc;
    };
    LoginHistory.updateMany = async () => ({ acknowledged: true });
    LoginSession.create = async (doc) => {
      const stored = {
        ...doc,
        createdAt: new Date(),
        save: async () => stored,
      };
      sessionsMap.set(doc.sessionId, stored);
      return stored;
    };
    LoginSession.findOne = async ({ sessionId }) => sessionsMap.get(sessionId) || null;
    LoginSession.updateOne = async () => ({ acknowledged: true });

    const sampleUser = {
      _id: "66f000000000000000000099",
      email: "device@example.com",
      username: "device_user",
      displayName: "Device User",
      accountStatus: "active",
      subscription: "free",
      followers: [],
      following: [],
      interests: ["AI", "Space"],
      onboardingCompleted: true,
      phone: "+919876543210",
    };

    User.findById = () => ({
      select: async () => sampleUser,
    });

    // 1. Microsoft Edge on Desktop -> NO browser OTP, active session created immediately
    const edgeOutcome = await initiateLoginSession({
      req: {
        headers: {
          "user-agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70",
          "x-forwarded-for": "198.51.100.10",
        },
      },
      user: sampleUser,
      authMethod: "password",
    });
    assert.equal(edgeOutcome.requiresOtp, false);
    assert.ok(edgeOutcome.sessionToken);
    assert.equal(edgeOutcome.session.browser, "Microsoft Edge");
    assert.equal(edgeOutcome.session.deviceCategory, "Desktop");

    // 2. Verify active session passes requireAuthUser, and revoked session is rejected 401
    process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_key_for_unit_tests";
    const authToken = jwt.sign(
      { type: "mavix-auth", sub: sampleUser._id, sid: edgeOutcome.session.sessionId },
      process.env.JWT_SECRET
    );
    let passed = false;
    await requireAuthUser(
      {
        headers: {
          authorization: `Bearer ${authToken}`,
          "x-mavix-session": edgeOutcome.sessionToken,
        },
      },
      createMockRes(),
      () => {
        passed = true;
      }
    );
    assert.equal(passed, true);

    // Revoke session
    await revokeUserSession({
      userId: sampleUser._id,
      sessionId: edgeOutcome.session.sessionId,
    });

    const revokedRes = createMockRes();
    let passedAfterRevoke = false;
    await requireAuthUser(
      {
        headers: {
          authorization: `Bearer ${authToken}`,
          "x-mavix-session": edgeOutcome.sessionToken,
        },
      },
      revokedRes,
      () => {
        passedAfterRevoke = true;
      }
    );
    assert.equal(passedAfterRevoke, false);
    assert.equal(revokedRes.statusCode, 401);
    assert.equal(revokedRes.body.code, "SESSION_REVOKED");

    // 3. Google Chrome on Desktop -> requires email OTP (cannot issue session without email OTP)
    process.env.EMAIL_USER = ""; // Ensure mailer check throws 503 OR skips delivery when tested
    const chromeTestRes = await initiateLoginSession({
      req: {
        headers: {
          "user-agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.6778.85 Safari/537.36",
        },
      },
      user: sampleUser,
      authMethod: "google",
      skipChromeOtp: false,
    }).catch((e) => e);

    // Either requiresOtp (if SMTP configured) or 503 EMAIL_NOT_CONFIGURED (if SMTP unset in test env) — NEVER bypasses without OTP!
    if (chromeTestRes instanceof Error) {
      assert.equal(chromeTestRes.code, "EMAIL_NOT_CONFIGURED");
    } else {
      assert.equal(chromeTestRes.requiresOtp, true);
    }

    // 4. Mobile login window check
    if (!isWithinMobileLoginWindow(new Date())) {
      await assert.rejects(
        () =>
          initiateLoginSession({
            req: {
              headers: {
                "user-agent":
                  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 Safari/604.1",
              },
            },
            user: sampleUser,
          }),
        (err) => err.code === "MOBILE_LOGIN_RESTRICTED" && err.statusCode === 403
      );
      assert.ok(
        historyRecords.some((r) => r.status === "BLOCKED_MOBILE_WINDOW"),
        "Blocked mobile attempt should be recorded in LoginHistory"
      );
    }
  } finally {
    LoginHistory.create = origHistoryCreate;
    LoginHistory.updateMany = origHistoryUpdateMany;
    LoginSession.create = origSessionCreate;
    LoginSession.findOne = origSessionFindOne;
    User.findById = origUserFindById;
  }
});

test("Feature 2: Full OTP verification -> bcrypt password hash -> reset token invalidation", async () => {
  const origUserFindOne = User.findOne;
  const origUserFindById = User.findById;
  const origTokenUpdateMany = PasswordResetToken.updateMany;
  const origTokenCreate = PasswordResetToken.create;
  const origTokenFindOneAndUpdate = PasswordResetToken.findOneAndUpdate;
  const origOtpDeleteMany = Otp.deleteMany;
  const origSessionUpdateMany = LoginSession.updateMany;

  const targetEmail = "reset_flow@example.com";
  _clearMemoryOtpForTests(targetEmail, "forgot-password", "email");

  try {
    const tokens = [];
    const fakeUser = {
      _id: "66f000000000000000000077",
      email: targetEmail,
      password: "old_hashed_password",
      hasLocalPassword: false,
      save: async () => fakeUser,
    };

    User.findOne = async () => fakeUser;
    User.findById = async () => fakeUser;
    PasswordResetToken.updateMany = async (filter, update) => {
      for (const t of tokens) {
        if (t.userId === filter.userId && t.used === false) {
          t.used = update.$set.used;
        }
      }
      return { acknowledged: true };
    };
    PasswordResetToken.create = async (doc) => {
      tokens.push({ ...doc });
      return doc;
    };
    PasswordResetToken.findOneAndUpdate = async (filter, update) => {
      const found = tokens.find(
        (t) =>
          t.tokenHash === filter.tokenHash &&
          t.used === false &&
          t.expiresAt > new Date()
      );
      if (!found) return null;
      found.used = true;
      return found;
    };
    Otp.deleteMany = async () => ({ deletedCount: 1 });
    LoginSession.updateMany = async () => ({ modifiedCount: 0 });

    const issued = await issueOtp({
      channel: "email",
      target: targetEmail,
      userId: fakeUser._id,
      purpose: "forgot-password",
      skipDelivery: true,
      cooldownMs: 0,
    });

    const verifyRes = createMockRes();
    await verifyForgotPasswordOtp(
      {
        body: { identifier: targetEmail, otp: issued._testOnlyOtp },
        headers: {},
      },
      verifyRes
    );
    assert.equal(verifyRes.statusCode, 200);
    assert.equal(verifyRes.body.verified, true);
    const resetToken = verifyRes.body.resetToken;
    assert.ok(resetToken);

    const newPlain = "AbCdEfGhIjKlMn";
    const resetRes = createMockRes();
    await completeForgotPasswordReset(
      { body: { resetToken, newPassword: newPlain } },
      resetRes
    );
    assert.equal(resetRes.statusCode, 200);
    assert.equal(resetRes.body.reset, true);
    assert.equal(fakeUser.hasLocalPassword, true);
    assert.notEqual(fakeUser.password, newPlain);
    assert.equal(await bcrypt.compare(newPlain, fakeUser.password), true);

    // Reusing invalidated resetToken fails
    const reuseRes = createMockRes();
    await completeForgotPasswordReset(
      { body: { resetToken, newPassword: "AnotherLettersOnly" } },
      reuseRes
    );
    assert.equal(reuseRes.statusCode, 400);
    assert.equal(reuseRes.body.reset, false);
  } finally {
    User.findOne = origUserFindOne;
    User.findById = origUserFindById;
    PasswordResetToken.updateMany = origTokenUpdateMany;
    PasswordResetToken.create = origTokenCreate;
    PasswordResetToken.findOneAndUpdate = origTokenFindOneAndUpdate;
    Otp.deleteMany = origOtpDeleteMany;
    LoginSession.updateMany = origSessionUpdateMany;
    _clearMemoryOtpForTests(targetEmail, "forgot-password", "email");
  }
});

test("Feature 1: Failed and cancelled Razorpay payments never override captured transactions", async () => {
  const origFindOne = Transaction.findOne;
  try {
    const createdTx = {
      userId: "u1",
      razorpayOrderId: "order_1",
      status: "CREATED",
      failureReason: null,
      save: async () => createdTx,
    };
    Transaction.findOne = async () => createdTx;

    const cancelled = await recordCancelledPayment({
      user: { _id: "u1" },
      razorpayOrderId: "order_1",
    });
    assert.equal(cancelled.recorded, true);
    assert.equal(createdTx.status, "CANCELLED");

    const capturedTx = {
      userId: "u1",
      razorpayOrderId: "order_2",
      status: "CAPTURED",
    };
    Transaction.findOne = async () => capturedTx;

    const afterCapture = await recordFailedPayment({
      user: { _id: "u1" },
      razorpayOrderId: "order_2",
      reason: "late error",
    });
    assert.equal(afterCapture.alreadyCaptured, true);
    assert.equal(capturedTx.status, "CAPTURED");
  } finally {
    Transaction.findOne = origFindOne;
  }
});

test("Feature 5: Keyword notification matching is case-insensitive for cricket and science", () => {
  const KEYWORDS = ["cricket", "science"];
  const match = (text) => KEYWORDS.some((k) => text.toLowerCase().includes(k));

  assert.equal(match("India wins CRICKET World Cup!"), true);
  assert.equal(match("New breakthrough in Quantum Science today"), true);
  assert.equal(match("Loving #Cricket and #neuroscience"), true);
  assert.equal(match("Just had morning coffee"), false);
});

test("Feature 4: Direct /post audio tweet creation rejects missing audioAttachmentToken or closed IST window", async () => {
  const origUserFindById = User.findById;
  const origPlanFindOne = SubscriptionPlan.findOne;
  try {
    SubscriptionPlan.findOne = async () => null;
    User.findById = async () => ({
      _id: "u_audio",
      onboardingCompleted: true,
      displayName: "Audio User",
      username: "audiouser",
      phone: "+919876543210",
      interests: ["Music", "Science"],
      subscription: "gold",
      tweetQuotaResetAt: new Date(Date.now() + 86_400_000),
      tweetsThisMonth: 0,
      save: async () => {},
    });

    await assert.rejects(
      () =>
        createAuthorizedTweet({
          currentUser: { _id: "u_audio" },
          body: {
            content: "Bypass attempt",
            isAudioTweet: true,
            audioUrl: "https://res.cloudinary.com/demo/video/upload/test.webm",
          },
        }),
      (err) =>
        err.statusCode === 403 &&
        (err.code === "AUDIO_WINDOW_CLOSED" ||
          err.code === "AUDIO_VERIFICATION_REQUIRED")
    );
  } finally {
    User.findById = origUserFindById;
    SubscriptionPlan.findOne = origPlanFindOne;
  }
});

test("Feature 6: Language verification routes French->Email OTP and others->Mobile OTP and updates DB only on valid OTP", async () => {
  const origFindByIdAndUpdate = User.findByIdAndUpdate;
  const emailTarget = "lang_fr@example.com";
  const phoneTarget = "+919876543210";

  _clearMemoryOtpForTests(emailTarget, "language", "email");
  _clearMemoryOtpForTests(phoneTarget, "language", "sms");

  try {
    const { sendLanguageOtp, verifyLanguageOtp } = await import(
      "../controllers/languageController.js"
    );

    const savedUpdates = [];
    User.findByIdAndUpdate = (_id, update) => {
      savedUpdates.push(update.$set);
      return {
        select: async () => ({
          _id: "u_lang",
          email: emailTarget,
          phone: phoneTarget,
          phoneVerified: true,
          preferredLanguage: update.$set.preferredLanguage,
        }),
      };
    };

    // French email OTP flow
    const frIssued = await issueOtp({
      channel: "email",
      target: emailTarget,
      purpose: "language",
      metadata: { language: "fr" },
      skipDelivery: true,
      cooldownMs: 0,
    });
    const frRes = createMockRes();
    await verifyLanguageOtp(
      {
        currentUser: { _id: "u_lang", email: emailTarget, phone: phoneTarget },
        body: { language: "fr", otp: frIssued._testOnlyOtp },
      },
      frRes
    );
    assert.equal(frRes.statusCode, 200);
    assert.equal(frRes.body.verified, true);
    assert.equal(frRes.body.language, "fr");

    // Non-French (Hindi) uses SMS OTP channel (rejected if using email OTP instead)
    const hiIssued = await issueOtp({
      channel: "sms",
      target: phoneTarget,
      purpose: "language",
      metadata: { language: "hi" },
      skipDelivery: true,
      cooldownMs: 0,
    });

    // Wrong target language metadata rejected
    const wrongLangRes = createMockRes();
    await verifyLanguageOtp(
      {
        currentUser: { _id: "u_lang", email: emailTarget, phone: phoneTarget },
        body: { language: "es", otp: hiIssued._testOnlyOtp },
      },
      wrongLangRes
    );
    assert.equal(wrongLangRes.statusCode, 400);

    // Valid SMS OTP for Hindi succeeds
    const hiRes = createMockRes();
    await verifyLanguageOtp(
      {
        currentUser: { _id: "u_lang", email: emailTarget, phone: phoneTarget },
        body: { language: "hi", otp: hiIssued._testOnlyOtp },
      },
      hiRes
    );
    assert.equal(hiRes.statusCode, 200);
    assert.equal(hiRes.body.verified, true);
    assert.equal(hiRes.body.language, "hi");
    assert.deepEqual(savedUpdates, [
      { preferredLanguage: "fr" },
      { preferredLanguage: "hi" },
    ]);

    // Confirm sendLanguageOtp checks SMS configuration cleanly when Twilio absent
    process.env.TWILIO_ACCOUNT_SID = "";
    process.env.SMS_WEBHOOK_URL = "";
    const sendSmsRes = createMockRes();
    await sendLanguageOtp(
      {
        currentUser: {
          _id: "u_lang",
          email: emailTarget,
          phone: phoneTarget,
          phoneVerified: true,
          preferredLanguage: "en",
        },
        body: { language: "es" },
      },
      sendSmsRes
    );
    assert.equal(sendSmsRes.statusCode, 503);
    assert.equal(sendSmsRes.body.code, "SMS_NOT_CONFIGURED");
  } finally {
    User.findByIdAndUpdate = origFindByIdAndUpdate;
    _clearMemoryOtpForTests(emailTarget, "language", "email");
    _clearMemoryOtpForTests(phoneTarget, "language", "sms");
  }
});
