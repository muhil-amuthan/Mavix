import nodemailer from "nodemailer";

let cachedTransporter = null;
let cachedCredKey = "";

export function getMailerCredentials() {
  const user = (process.env.EMAIL_USER || "").trim();
  // Gmail App Passwords are often copied with spaces (xxxx xxxx xxxx xxxx)
  const pass = (process.env.EMAIL_PASS || "").replace(/\s+/g, "");
  return { user, pass };
}

export function isMailerConfigured() {
  const { user, pass } = getMailerCredentials();
  return Boolean(
    user &&
      pass &&
      !user.startsWith("your_") &&
      !pass.startsWith("your_")
  );
}

/**
 * Returns a configured Nodemailer Gmail SMTP transporter.
 * Throws without logging secrets if credentials are missing.
 */
export function getMailTransporter() {
  if (!isMailerConfigured()) {
    throw new Error(
      "Gmail SMTP credentials (EMAIL_USER / EMAIL_PASS) are not configured in backend/.env"
    );
  }

  const { user, pass } = getMailerCredentials();
  const credKey = `${user}:${pass.length}`;

  if (!cachedTransporter || cachedCredKey !== credKey) {
    cachedTransporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user, pass },
    });
    cachedCredKey = credKey;
  }

  return cachedTransporter;
}
