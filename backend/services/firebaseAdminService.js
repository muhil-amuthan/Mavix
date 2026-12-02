import crypto from "crypto";

let cachedAccessToken = null;
let cachedTokenExpiry = 0;

function readServiceAccount() {
  const rawJson = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim();
  if (rawJson && rawJson.startsWith("{")) {
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed.client_email && parsed.private_key) {
        return {
          clientEmail: parsed.client_email,
          privateKey: String(parsed.private_key).replace(/\\n/g, "\n"),
          projectId: parsed.project_id || process.env.FIREBASE_PROJECT_ID,
        };
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  const clientEmail = String(process.env.FIREBASE_CLIENT_EMAIL || "").trim();
  const privateKey = String(process.env.FIREBASE_PRIVATE_KEY || "")
    .replace(/\\n/g, "\n")
    .trim();
  const projectId = String(process.env.FIREBASE_PROJECT_ID || "").trim();

  if (
    clientEmail &&
    privateKey &&
    projectId &&
    !clientEmail.startsWith("your_") &&
    !privateKey.startsWith("your_")
  ) {
    return { clientEmail, privateKey, projectId };
  }

  return null;
}

export function isFirebaseAdminConfigured() {
  return Boolean(readServiceAccount());
}

async function getGoogleOAuthToken(sa) {
  if (cachedAccessToken && Date.now() < cachedTokenExpiry - 60_000) {
    return cachedAccessToken;
  }

  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString(
    "base64url"
  );
  const claim = Buffer.from(
    JSON.stringify({
      iss: sa.clientEmail,
      scope: "https://www.googleapis.com/auth/identitytoolkit",
      aud: "https://oauth2.googleapis.com/token",
      exp: now + 3600,
      iat: now,
    })
  ).toString("base64url");

  const signer = crypto.createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const signature = signer.sign(sa.privateKey, "base64url");
  const assertion = `${header}.${claim}.${signature}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }).toString(),
  });

  if (!res.ok) {
    throw new Error("Failed to acquire Google OAuth access token for Firebase Admin");
  }

  const data = await res.json();
  cachedAccessToken = data.access_token;
  cachedTokenExpiry = Date.now() + Number(data.expires_in || 3600) * 1000;
  return cachedAccessToken;
}

/**
 * Updates a Firebase user's password via Identity Toolkit Admin API when
 * service account credentials are configured. Returns true if updated, false if unconfigured.
 */
export async function updateFirebaseAuthPassword({ firebaseUid, newPassword }) {
  const sa = readServiceAccount();
  if (!sa || !firebaseUid) return false;

  const accessToken = await getGoogleOAuthToken(sa);
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(
      sa.projectId
    )}/accounts:update`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        localId: firebaseUid,
        password: newPassword,
      }),
    }
  );

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || "Failed to update Firebase Authentication password"
    );
  }
  return true;
}
