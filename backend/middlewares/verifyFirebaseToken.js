import jwt from "jsonwebtoken";

// Google's official public X.509 certificates for Firebase Auth ID tokens
const GOOGLE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

let cachedCerts = null;
let certsExpiresAt = 0;

async function getGooglePublicCerts() {
  if (cachedCerts && Date.now() < certsExpiresAt) {
    return cachedCerts;
  }

  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Google public keys (${res.status})`);
  }

  const cacheControl = res.headers.get("cache-control") || "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSeconds = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;

  cachedCerts = await res.json();
  certsExpiresAt = Date.now() + maxAgeSeconds * 1000;
  return cachedCerts;
}

/**
 * Parses and cryptographically verifies a Firebase ID token from an
 * `Authorization: Bearer <token>` header. Throws an error with `statusCode`
 * when missing or invalid.
 */
export async function extractAndVerifyFirebaseToken(authHeader) {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    const err = new Error("Authorization token required");
    err.statusCode = 401;
    throw err;
  }

  const idToken = authHeader.split(" ")[1]?.trim();
  if (!idToken) {
    const err = new Error("Authorization token required");
    err.statusCode = 401;
    throw err;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) {
    console.error("❌ FIREBASE_PROJECT_ID missing in backend/.env");
    const err = new Error("Server Firebase configuration missing");
    err.statusCode = 500;
    throw err;
  }

  const decodedHeader = jwt.decode(idToken, { complete: true });
  const kid = decodedHeader?.header?.kid;
  if (!kid || decodedHeader?.header?.alg !== "RS256") {
    const err = new Error("Invalid Firebase token header");
    err.statusCode = 401;
    throw err;
  }

  const certs = await getGooglePublicCerts();
  const cert = certs[kid];
  if (!cert) {
    const err = new Error("Unknown Firebase token key ID");
    err.statusCode = 401;
    throw err;
  }

  let payload;
  try {
    payload = jwt.verify(idToken, cert, {
      algorithms: ["RS256"],
      audience: projectId,
      issuer: `https://securetoken.google.com/${projectId}`,
    });
  } catch {
    const err = new Error("Invalid or expired Firebase token");
    err.statusCode = 401;
    throw err;
  }

  if (!payload.sub || typeof payload.sub !== "string") {
    const err = new Error("Invalid Firebase token subject");
    err.statusCode = 401;
    throw err;
  }

  return {
    uid: payload.sub,
    email: payload.email ? String(payload.email).toLowerCase() : null,
    emailVerified: Boolean(payload.email_verified),
    name: payload.name || null,
    picture: payload.picture || null,
    provider: payload.firebase?.sign_in_provider || "password",
  };
}

/**
 * Express middleware verifying a Firebase ID token and attaching `req.firebaseUser`.
 */
export default async function verifyFirebaseToken(req, res, next) {
  try {
    req.firebaseUser = await extractAndVerifyFirebaseToken(
      req.headers.authorization
    );
    next();
  } catch (err) {
    return res
      .status(err.statusCode || 401)
      .json({ error: err.message || "Invalid or expired Firebase token" });
  }
}
