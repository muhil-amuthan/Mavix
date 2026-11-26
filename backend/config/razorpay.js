import Razorpay from "razorpay";

let cachedInstance = null;
let cachedKey = "";

export function isRazorpayConfigured() {
  const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
  return Boolean(
    keyId &&
      keySecret &&
      !keyId.startsWith("your_") &&
      !keySecret.startsWith("your_")
  );
}

export function isTestModeKey() {
  const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
  return keyId.startsWith("rzp_test_");
}

/**
 * Returns the official Razorpay SDK client configured strictly in Test Mode
 * unless ALLOW_LIVE_PAYMENTS=true is explicitly set.
 */
export function getRazorpayClient() {
  if (!isRazorpayConfigured()) {
    throw new Error(
      "Razorpay credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured in backend/.env"
    );
  }

  const keyId = process.env.RAZORPAY_KEY_ID.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET.trim();

  if (keyId.startsWith("rzp_live_") && process.env.ALLOW_LIVE_PAYMENTS !== "true") {
    throw new Error(
      "Live Razorpay keys are blocked. Use Test Mode keys (rzp_test_*) until explicitly approved."
    );
  }

  const cacheSig = `${keyId}:${keySecret.length}`;
  if (!cachedInstance || cachedKey !== cacheSig) {
    cachedInstance = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });
    cachedKey = cacheSig;
  }

  return cachedInstance;
}
