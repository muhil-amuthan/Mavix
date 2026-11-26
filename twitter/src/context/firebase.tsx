import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getAnalytics, Analytics } from "firebase/analytics";

// ─────────────────────────────────────────────────────────────────────────────
// Firebase configuration is loaded exclusively from environment variables.
// Never hardcode these values here — set them in twitter/.env.local (dev)
// and in your Vercel project environment variables (production).
// ─────────────────────────────────────────────────────────────────────────────

const firebaseConfig = {
  apiKey:            process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain:        process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId:         process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket:     process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId:             process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId:     process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

// ─── Validate required keys at startup ───────────────────────────────────────
const REQUIRED_KEYS: (keyof typeof firebaseConfig)[] = [
  "apiKey",
  "authDomain",
  "projectId",
  "storageBucket",
  "messagingSenderId",
  "appId",
];

const missing = REQUIRED_KEYS.filter((k) => !firebaseConfig[k]);
if (missing.length > 0) {
  throw new Error(
    `❌ Firebase: missing environment variables — ${missing
      .map((k) => `NEXT_PUBLIC_FIREBASE_${k.replace(/([A-Z])/g, "_$1").toUpperCase()}`)
      .join(", ")}\n` +
      "→ Add them to twitter/.env.local for development."
  );
}

// ─── Initialise Firebase (guard against Next.js hot-reload double-init) ──────
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// ─── Analytics (browser only, safe guard) ────────────────────────────────────
export let analytics: Analytics | null = null;
if (typeof window !== "undefined" && firebaseConfig.measurementId) {
  try {
    analytics = getAnalytics(app);
  } catch (err) {
    if (process.env.NODE_ENV === "development") {
      console.warn("Firebase Analytics skipped:", err);
    }
  }
}

// ─── Auth ─────────────────────────────────────────────────────────────────────
export const auth = getAuth(app);

export default app;
