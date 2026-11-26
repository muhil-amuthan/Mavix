import { extractAndVerifyFirebaseToken } from "./verifyFirebaseToken.js";
import User from "../modals/user.js";

async function resolveMongoUser(firebaseUser) {
  const { uid, email } = firebaseUser;
  const query = email
    ? { $or: [{ firebaseUid: uid }, { email }] }
    : { firebaseUid: uid };

  const user = await User.findOne(query).select("-password");
  if (user && !user.firebaseUid && uid) {
    user.firebaseUid = uid;
    await user.save();
  }
  return user;
}

/**
 * Verifies the Firebase ID token from `Authorization: Bearer <token>`,
 * resolves the corresponding MongoDB user (never trusting client-supplied IDs),
 * and attaches `req.currentUser`.
 */
export default async function requireAuthUser(req, res, next) {
  try {
    const firebaseUser = await extractAndVerifyFirebaseToken(
      req.headers.authorization
    );
    const user = await resolveMongoUser(firebaseUser);
    if (!user) {
      return res
        .status(404)
        .json({ error: "Authenticated user record not found" });
    }

    req.firebaseUser = firebaseUser;
    req.currentUser = user;
    next();
  } catch (err) {
    return res
      .status(err.statusCode || 401)
      .json({ error: err.message || "Authentication required" });
  }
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
    const firebaseUser = await extractAndVerifyFirebaseToken(authHeader);
    req.firebaseUser = firebaseUser;
    req.currentUser = await resolveMongoUser(firebaseUser);
  } catch {
    req.currentUser = null;
  }
  next();
}
