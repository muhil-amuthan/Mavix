import nodemailer from "nodemailer";

let cachedTransporter = null;
let cachedCredKey = "";

function cleanEnvValue(value) {
  return String(value || "").trim();
}

function isRealSecret(value) {
  return Boolean(
    value &&
      !value.startsWith("your_") &&
      !value.startsWith("replace_")
  );
}

export function getMailerCredentials() {
  const user = cleanEnvValue(process.env.EMAIL_USER);
  // Gmail App Passwords are often copied with spaces (xxxx xxxx xxxx xxxx)
  const pass = cleanEnvValue(process.env.EMAIL_PASS).replace(/\s+/g, "");
  return { user, pass };
}

export function getSenderAddress() {
  const explicitFrom = cleanEnvValue(
    process.env.EMAIL_FROM || process.env.RESEND_FROM_EMAIL
  );
  if (explicitFrom) return explicitFrom;

  const { user } = getMailerCredentials();
  if (user && !user.startsWith("your_")) {
    return user;
  }

  return "";
}

/**
 * Returns active email transport capabilities.
 * Supports HTTPS email APIs (port 443 — works on hosts like Render Free Tier that
 * block outbound TCP SMTP ports 25/465/587) as well as Nodemailer SMTP.
 */
export function getEmailTransportInfo() {
  const resendApiKey = cleanEnvValue(process.env.RESEND_API_KEY);
  const brevoApiKey = cleanEnvValue(process.env.BREVO_API_KEY);
  const sendgridApiKey = cleanEnvValue(process.env.SENDGRID_API_KEY);
  const webhookUrl = cleanEnvValue(process.env.EMAIL_WEBHOOK_URL);
  const webhookSecret = cleanEnvValue(process.env.EMAIL_WEBHOOK_SECRET);
  const { user, pass } = getMailerCredentials();

  const hasResend = isRealSecret(resendApiKey) && Boolean(getSenderAddress());
  const hasBrevo = isRealSecret(brevoApiKey) && Boolean(getSenderAddress());
  const hasSendgrid = isRealSecret(sendgridApiKey) && Boolean(getSenderAddress());
  const hasWebhook = Boolean(
    webhookUrl &&
      (webhookUrl.startsWith("https://") || webhookUrl.startsWith("http://"))
  );
  const hasSmtp = isRealSecret(user) && isRealSecret(pass);

  let mode = "none";
  if (hasBrevo) mode = "brevo";
  else if (hasResend) mode = "resend";
  else if (hasSendgrid) mode = "sendgrid";
  else if (hasWebhook) mode = "webhook";
  else if (hasSmtp) mode = "smtp";

  return {
    configured: hasBrevo || hasResend || hasSendgrid || hasWebhook || hasSmtp,
    hasHttpProvider: hasBrevo || hasResend || hasSendgrid || hasWebhook,
    hasBrevo,
    hasResend,
    hasSendgrid,
    hasWebhook,
    hasSmtp,
    mode,
    brevoApiKey,
    resendApiKey,
    sendgridApiKey,
    webhookUrl,
    webhookSecret,
  };
}

export function isMailerConfigured() {
  return getEmailTransportInfo().configured;
}

/**
 * Returns a configured Nodemailer SMTP transporter with short connection timeouts
 * so blocked SMTP ports fail quickly instead of stalling HTTP login requests.
 */
export function getMailTransporter() {
  const { user, pass } = getMailerCredentials();
  if (!isRealSecret(user) || !isRealSecret(pass)) {
    throw new Error(
      "Email credentials are not configured. Set BREVO_API_KEY, RESEND_API_KEY, SENDGRID_API_KEY, EMAIL_WEBHOOK_URL, or EMAIL_USER/EMAIL_PASS in backend/.env"
    );
  }

  const host = cleanEnvValue(process.env.EMAIL_HOST);
  const rawPort = Number(process.env.EMAIL_PORT || 0);
  const port = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 465;
  const secure =
    process.env.EMAIL_SECURE !== undefined
      ? process.env.EMAIL_SECURE === "true"
      : port === 465;

  const credKey = `${host || "gmail"}:${port}:${secure}:${user}:${pass.length}`;

  if (!cachedTransporter || cachedCredKey !== credKey) {
    const transportConfig = host
      ? {
          host,
          port,
          secure,
          auth: { user, pass },
        }
      : {
          service: "gmail",
          auth: { user, pass },
        };

    cachedTransporter = nodemailer.createTransport({
      ...transportConfig,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    });
    cachedCredKey = credKey;
  }

  return cachedTransporter;
}
