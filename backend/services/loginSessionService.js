import crypto from "crypto";
import jwt from "jsonwebtoken";
import LoginHistory from "../modals/LoginHistory.js";
import LoginSession from "../modals/LoginSession.js";
import User from "../modals/user.js";
import { parseClientEnvironment } from "../utils/userAgentParser.js";
import {
  getWindowMetadata,
  isWithinMobileLoginWindow,
} from "../utils/istTime.js";
import { issueOtp, validateAndConsumeOtp } from "./otpService.js";
import { formatSafeUser } from "../utils/userSerializer.js";

const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function getJwtSecret() {
  return process.env.JWT_SECRET || "mavix_otp_fallback_hmac_key";
}

function maskEmail(email) {
  const str = String(email || "");
  const [local, domain] = str.split("@");
  if (!local || !domain) return "***";
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

export function signSessionToken({ userId, sessionId }) {
  return jwt.sign(
    {
      type: "mavix-session",
      sub: String(userId),
      sid: sessionId,
    },
    getJwtSecret(),
    { expiresIn: "30d" }
  );
}

export function signMavixAuthToken({ userId, sessionId }) {
  return jwt.sign(
    {
      type: "mavix-auth",
      sub: String(userId),
      sid: sessionId,
    },
    getJwtSecret(),
    { expiresIn: "30d" }
  );
}

function signChromeChallengeToken({ userId, authMethod, env }) {
  return jwt.sign(
    {
      type: "chrome-login-challenge",
      sub: String(userId),
      authMethod,
      browser: env.browser,
      browserVersion: env.browserVersion,
      browserDisplay: env.browserDisplay,
      os: env.os,
      deviceCategory: env.deviceCategory,
      ipAddress: env.ipAddress,
      userAgent: env.userAgent,
    },
    getJwtSecret(),
    { expiresIn: "10m" }
  );
}

export function verifyChromeChallengeToken(token) {
  if (!token || typeof token !== "string") {
    const err = new Error("Login verification challenge token is required");
    err.statusCode = 400;
    throw err;
  }

  try {
    const payload = jwt.verify(token.trim(), getJwtSecret(), {
      algorithms: ["HS256"],
    });
    if (payload?.type !== "chrome-login-challenge" || !payload?.sub) {
      throw new Error("Invalid challenge type");
    }
    return payload;
  } catch {
    const err = new Error(
      "Login verification session expired. Please sign in again."
    );
    err.statusCode = 401;
    throw err;
  }
}

async function createActiveSessionAndLog({
  user,
  env,
  authMethod = "password",
}) {
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  const session = await LoginSession.create({
    userId: user._id,
    sessionId,
    browser: env.browser,
    browserVersion: env.browserVersion,
    browserDisplay: env.browserDisplay,
    os: env.os,
    deviceCategory: env.deviceCategory,
    ipAddress: env.ipAddress,
    authMethod,
    isActive: true,
    lastActivityAt: new Date(),
    expiresAt,
  });

  await LoginHistory.create({
    userId: user._id,
    sessionId,
    browser: env.browser,
    browserVersion: env.browserVersion,
    browserDisplay: env.browserDisplay,
    os: env.os,
    deviceCategory: env.deviceCategory,
    ipAddress: env.ipAddress,
    userAgent: env.userAgent,
    authMethod,
    status: "SUCCESS",
    loginAt: new Date(),
  });

  const sessionToken = signSessionToken({ userId: user._id, sessionId });
  const authToken =
    authMethod === "local-password"
      ? signMavixAuthToken({ userId: user._id, sessionId })
      : null;

  return {
    requiresOtp: false,
    sessionToken,
    ...(authToken ? { authToken } : {}),
    session: {
      sessionId: session.sessionId,
      browser: session.browser,
      browserVersion: session.browserVersion,
      browserDisplay: session.browserDisplay,
      os: session.os,
      deviceCategory: session.deviceCategory,
      ipAddress: session.ipAddress,
      authMethod: session.authMethod,
      isActive: session.isActive,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
    },
    user: formatSafeUser(user),
  };
}

/**
 * Initiates an authenticated login session after primary credential / OAuth verification.
 * Enforces:
 * 1. Mobile login window: 10:00 AM – 1:00 PM IST (server Asia/Kolkata clock)
 * 2. Google Chrome: requires Email OTP verification before issuing active session
 * 3. Microsoft Edge & other browsers: allowed without browser-specific OTP
 */
export async function initiateLoginSession({
  req,
  user,
  authMethod = "password",
  hardwareFormFactor = "",
  skipChromeOtp = false,
}) {
  if (!user) {
    const err = new Error("User account not found");
    err.statusCode = 404;
    throw err;
  }

  if (user.accountStatus === "suspended") {
    const err = new Error(
      "Your account is currently suspended. Contact Mavix support."
    );
    err.statusCode = 403;
    throw err;
  }

  const env = parseClientEnvironment(req, { hardwareFormFactor });

  // 1. Mobile login time restriction (10:00 AM – 1:00 PM IST) BEFORE creating session
  if (env.isMobile && !isWithinMobileLoginWindow(new Date())) {
    const meta = getWindowMetadata("mobile-login", new Date());
    await LoginHistory.create({
      userId: user._id,
      browser: env.browser,
      browserVersion: env.browserVersion,
      browserDisplay: env.browserDisplay,
      os: env.os,
      deviceCategory: env.deviceCategory,
      ipAddress: env.ipAddress,
      userAgent: env.userAgent,
      authMethod,
      status: "BLOCKED_MOBILE_WINDOW",
      failureReason:
        "Mobile logins are allowed only between 10:00 AM and 1:00 PM IST.",
      loginAt: new Date(),
    });

    const err = new Error(
      "Mobile login is allowed only between 10:00 AM and 1:00 PM IST."
    );
    err.statusCode = 403;
    err.code = "MOBILE_LOGIN_RESTRICTED";
    err.meta = meta;
    throw err;
  }

  // 2. Google Chrome requires email OTP verification before creating an active session
  if (env.isChrome && !skipChromeOtp) {
    const otpResult = await issueOtp({
      channel: "email",
      target: user.email,
      userId: user._id,
      purpose: "login-chrome",
      purposeLabel: "Chrome Browser Login Verification",
      metadata: {
        authMethod,
        browserDisplay: env.browserDisplay,
        deviceCategory: env.deviceCategory,
      },
    });

    await LoginHistory.create({
      userId: user._id,
      browser: env.browser,
      browserVersion: env.browserVersion,
      browserDisplay: env.browserDisplay,
      os: env.os,
      deviceCategory: env.deviceCategory,
      ipAddress: env.ipAddress,
      userAgent: env.userAgent,
      authMethod,
      status: "OTP_PENDING",
      loginAt: new Date(),
    });

    const loginChallengeToken = signChromeChallengeToken({
      userId: user._id,
      authMethod,
      env,
    });

    return {
      requiresOtp: true,
      loginChallengeToken,
      maskedEmail: maskEmail(user.email),
      expiresAt: otpResult.expiresAt,
      environment: {
        browser: env.browser,
        browserVersion: env.browserVersion,
        browserDisplay: env.browserDisplay,
        os: env.os,
        deviceCategory: env.deviceCategory,
        ipAddress: env.ipAddress,
      },
      message:
        "Google Chrome sign-in detected. Enter the 6-digit OTP sent to your registered email.",
    };
  }

  // 3. Microsoft Edge & other allowed browsers create active session immediately
  return await createActiveSessionAndLog({ user, env, authMethod });
}

/**
 * Completes a Chrome login challenge after verifying the email OTP.
 */
export async function completeChromeOtpLogin({
  req,
  loginChallengeToken,
  otp,
}) {
  const challenge = verifyChromeChallengeToken(loginChallengeToken);
  const user = await User.findById(challenge.sub).select("-password");
  if (!user) {
    const err = new Error("User account not found");
    err.statusCode = 404;
    throw err;
  }
  if (user.accountStatus === "suspended") {
    const err = new Error("Your account is currently suspended.");
    err.statusCode = 403;
    throw err;
  }

  const env = parseClientEnvironment(req);
  if (
    (env.isMobile || challenge.deviceCategory === "Mobile") &&
    !isWithinMobileLoginWindow(new Date())
  ) {
    const err = new Error(
      "Mobile login is allowed only between 10:00 AM and 1:00 PM IST."
    );
    err.statusCode = 403;
    err.code = "MOBILE_LOGIN_RESTRICTED";
    throw err;
  }

  try {
    await validateAndConsumeOtp({
      channel: "email",
      target: user.email,
      otp,
      purpose: "login-chrome",
    });
  } catch (otpErr) {
    await LoginHistory.create({
      userId: user._id,
      browser: challenge.browser || env.browser,
      browserVersion: challenge.browserVersion || env.browserVersion,
      browserDisplay: challenge.browserDisplay || env.browserDisplay,
      os: challenge.os || env.os,
      deviceCategory: challenge.deviceCategory || env.deviceCategory,
      ipAddress: env.ipAddress,
      userAgent: env.userAgent,
      authMethod: challenge.authMethod || "password",
      status: "OTP_FAILED",
      failureReason: otpErr.message,
      loginAt: new Date(),
    });
    throw otpErr;
  }

  return await createActiveSessionAndLog({
    user,
    env: {
      ...env,
      browser: challenge.browser || env.browser,
      browserVersion: challenge.browserVersion || env.browserVersion,
      browserDisplay: challenge.browserDisplay || env.browserDisplay,
      os: challenge.os || env.os,
      deviceCategory: challenge.deviceCategory || env.deviceCategory,
    },
    authMethod: challenge.authMethod || "password",
  });
}

export async function resendChromeOtp({ loginChallengeToken }) {
  const challenge = verifyChromeChallengeToken(loginChallengeToken);
  const user = await User.findById(challenge.sub).select("-password");
  if (!user) {
    const err = new Error("User account not found");
    err.statusCode = 404;
    throw err;
  }

  const otpResult = await issueOtp({
    channel: "email",
    target: user.email,
    userId: user._id,
    purpose: "login-chrome",
    purposeLabel: "Chrome Browser Login Verification",
  });

  return {
    sent: true,
    maskedEmail: maskEmail(user.email),
    expiresAt: otpResult.expiresAt,
    resendCount: otpResult.resendCount,
  };
}

export async function listUserLoginHistory(userId, currentSessionId = null) {
  const [historyDocs, activeSessions] = await Promise.all([
    LoginHistory.find({ userId }).sort({ loginAt: -1 }).limit(50),
    LoginSession.find({
      userId,
      isActive: true,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    })
      .sort({ lastActivityAt: -1 })
      .limit(20),
  ]);

  const sessionMap = new Map(
    activeSessions.map((s) => [s.sessionId, s])
  );

  const sessions = activeSessions.map((s) => ({
    sessionId: s.sessionId,
    browser: s.browser,
    browserVersion: s.browserVersion,
    browserDisplay: s.browserDisplay,
    os: s.os,
    deviceCategory: s.deviceCategory,
    ipAddress: s.ipAddress,
    authMethod: s.authMethod,
    isActive: s.isActive,
    lastActivityAt: s.lastActivityAt,
    createdAt: s.createdAt,
    expiresAt: s.expiresAt,
    isCurrent: Boolean(currentSessionId && s.sessionId === currentSessionId),
  }));

  const history = historyDocs.map((h) => {
    const obj = h.toObject();
    const active = obj.sessionId ? sessionMap.get(obj.sessionId) : null;
    return {
      ...obj,
      sessionActive: Boolean(active),
      isCurrentSession: Boolean(
        currentSessionId && obj.sessionId === currentSessionId
      ),
    };
  });

  return { history, activeSessions: sessions };
}

export async function revokeUserSession({
  userId,
  sessionId,
  reason = "Revoked by user",
}) {
  const session = await LoginSession.findOne({ sessionId });
  if (!session) {
    const err = new Error("Session not found");
    err.statusCode = 404;
    throw err;
  }
  if (String(session.userId) !== String(userId)) {
    const err = new Error("You can only revoke your own sessions");
    err.statusCode = 403;
    throw err;
  }

  if (session.isActive) {
    session.isActive = false;
    session.revokedAt = new Date();
    session.revokedReason = reason;
    await session.save();

    await LoginHistory.updateMany(
      { userId, sessionId, status: "SUCCESS" },
      { $set: { status: "REVOKED", failureReason: reason } }
    );
  }

  return { revoked: true, sessionId };
}

export async function revokeOtherUserSessions({ userId, currentSessionId }) {
  const query = {
    userId,
    isActive: true,
    ...(currentSessionId ? { sessionId: { $ne: currentSessionId } } : {}),
  };

  const toRevoke = await LoginSession.find(query).select("sessionId");
  const ids = toRevoke.map((s) => s.sessionId);

  if (ids.length > 0) {
    await LoginSession.updateMany(
      { userId, sessionId: { $in: ids } },
      {
        $set: {
          isActive: false,
          revokedAt: new Date(),
          revokedReason: "Revoked other sessions by user",
        },
      }
    );
    await LoginHistory.updateMany(
      { userId, sessionId: { $in: ids }, status: "SUCCESS" },
      {
        $set: {
          status: "REVOKED",
          failureReason: "Revoked other sessions by user",
        },
      }
    );
  }

  return { revokedCount: ids.length };
}
