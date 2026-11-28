import { isUserAdmin } from "../utils/userSerializer.js";

/**
 * Enforces backend administrator authorization after `requireAuthUser`.
 * Never trusts client-supplied role headers or payload fields.
 */
export default function requireAdmin(req, res, next) {
  if (!req.currentUser) {
    return res.status(401).json({ error: "Authentication required" });
  }

  if (req.currentUser.accountStatus === "suspended") {
    return res.status(403).json({ error: "Account is suspended" });
  }

  if (!isUserAdmin(req.currentUser)) {
    return res.status(403).json({ error: "Administrator access required" });
  }

  next();
}
