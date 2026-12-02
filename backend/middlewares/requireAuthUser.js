import jwt from "jsonwebtoken";
import { extractAndVerifyFirebaseToken } from "./verifyFirebaseToken.js";
import User from "../modals/user.js";
import LoginSession from "../modals/LoginSession.js";

function getJwtSecret() {
  return process.env.JWT_SECRET || "mavix_otp_fallback_hmac_key";
}

function tryVerifyMavixJwt(token) {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), {
      algorithms: ["HS256"],
    });
    if (decoded && decoded.type === "mavix-auth" && decoded.sub) {
      return decoded;
    }
    return null;
  } catch {
    return null;
  }
}

export function verifySessionJwt(sessionToken) {
  if (!sessionToken || typeof sessionToken !== "string") return null;
  try {
    const decoded = jwt.verify(sessionToken.trim(), getJwtSecret(), {
      algorithms: ["HS256"],
    });
    if (decoded && decoded.type === "mavix-session" && decoded.sid && decoded.sub) {
      return decoded;
    }
    return null;
  } catch {
    return null;
  }
}

async function resolveMongoUser(firebaseUser) {
  const { uid, email, emailVerified } = firebaseUser;
  const query = email
    ? { $or: [{ firebaseUid: uid }, { email }] }
    : { firebaseUid: uid };

  const user = await User.findOne(query).select("-password");
  if (user) {
    let dirty = false;
    if (!user.firebaseUid && uid) {
      user.firebaseUid = uid;
      dirty = true;
    }
    if (emailVerified && !user.emailVerified) {
      user.emailVerified = true;
      dirty = true;
    }
    if (dirty) await user.save();
  }
  return user;
}

async function validateActiveSessionIfPresent(req, user) {
  const rawSessionToken = req.headers["x-mavix-session"];
  const authHeader = req.headers.authorization || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const mavixAuth = bearer ? tryVerifyMavixJwt(bearer) : null;

  const sessionId =
    (rawSessionToken ? verifySessionJwt(rawSessionToken)?.sid : null) ||
    mavixAuth?.sid ||
    null;

  if (rawSessionToken && !sessionId) {
    const err = new Error("Invalid or expired session token");
    err.statusCode = 401;
    err.code = "SESSION_INVALID";
    throw err;
  }

  if (!sessionId) {
    return null;
  }

  const session = await LoginSession.findOne({ sessionId });
  if (
    !session ||
    String(session.userId) !== String(user._id) ||
    !session.isActive ||
    session.revokedAt ||
    new Date(session.expiresAt).getTime() < Date.now()
  ) {
    const err = new Error("Your session has been revoked or expired. Please sign in again.");
    err.statusCode = 401;
    err.code = "SESSION_REVOKED";
    throw err;
  }

  // Throttle lastActivityAt writes to once per minute
  if (Date.now() - new Date(session.lastActivityAt || 0).getTime() > 60_000) {
    LoginSession.updateOne(
      { _id: session._id },
      { $set: { lastActivityAt: new Date() } }
    ).catch(() => {});
  }

  return session;
}

/**
 * Verifies either a Firebase ID token or a Mavix Auth JWT from `Authorization: Bearer <token>`,
 * resolves the corresponding MongoDB user, verifies any active LoginSession is not revoked,
 * and attaches `req.currentUser` and `req.currentSession`.
 */
export default async function requireAuthUser(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Authorization token required" });
    }

    const token = authHeader.split(" ")[1]?.trim();
    if (!token) {
      return res.status(401).json({ error: "Authorization token required" });
    }

    const mavixJwt = tryVerifyMavixJwt(token);
    let user = null;

    if (mavixJwt) {
      user = await User.findById(mavixJwt.sub).select("-password");
      if (!user) {
        return res.status(404).json({ error: "Authenticated user record not found" });
      }
      req.firebaseUser = {
        uid: user.firebaseUid || String(user._id),
        email: user.email,
        emailVerified: Boolean(user.emailVerified),
        provider: "local-password",
      };
    } else {
      const firebaseUser = await extractAndVerifyFirebaseToken(authHeader);
      user = await resolveMongoUser(firebaseUser);
      if (!user) {
        return res
          .status(404)
          .json({ error: "Authenticated user record not found" });
      }
      req.firebaseUser = firebaseUser;
    }

    const session = await validateActiveSessionIfPresent(req, user);
    req.currentUser = user;
    req.currentSession = session;
    next();
  } catch (err) {
    return res.status(err.statusCode || 401).json({
      error: err.message || "Authentication required",
      ...(err.code ? { code: err.code } : {}),
    });
  }
}

/**
 * Rejects requests from suspended or deactivated accounts after `requireAuthUser`.
 */
export function requireActiveUser(req, res, next) {
  if (!req.currentUser) {
    return res.status(401).json({ error: "Authentication required" });
  }
  if (req.currentUser.accountStatus === "suspended") {
    return res.status(403).json({
      error: "Your account is currently suspended. Contact Mavix support.",
    });
  }
  if (req.currentUser.accountStatus === "deactivated") {
    return res.status(403).json({
      error: "Your account is deactivated.",
    });
  }
  next();
}

/**
 * Optional auth helper: populates `req.currentUser` when a valid Bearer token
 * is sent, otherwise continues with `req.currentUser = null`.
 */
export async function optionalAuthUser(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    req.currentUser = null;
    return next();
  }

  try {
    const token = authHeader.split(" ")[1]?.trim();
    const mavixJwt = token ? tryVerifyMavixJwt(token) : null;
    if (mavixJwt) {
      const user = await User.findById(mavixJwt.sub).select("-password");
      if (user) {
        await validateActiveSessionIfPresent(req, user);
        req.currentUser = user;
        req.firebaseUser = {
          uid: user.firebaseUid || String(user._id),
          email: user.email,
          emailVerified: Boolean(user.emailVerified),
          provider: "local-password",
        };
      }
    } else {
      const firebaseUser = await extractAndVerifyFirebaseToken(authHeader);
      const user = await resolveMongoUser(firebaseUser);
      if (user) {
        await validateActiveSessionIfPresent(req, user);
        req.firebaseUser = firebaseUser;
        req.currentUser = user;
      }
    }
  } catch {
    req.currentUser = null;
  }
  next();
}
