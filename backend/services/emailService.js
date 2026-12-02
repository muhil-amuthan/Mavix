import { getMailTransporter, getMailerCredentials } from "../config/mailer.js";
import {
  buildOtpEmail,
  buildPasswordResetNoticeEmail,
  buildWelcomeSecurityEmail,
  buildSecurityAlertEmail,
  buildSubscriptionInvoiceEmail,
} from "../utils/emailTemplates.js";

/**
 * Reusable Mavix email sender built on Nodemailer + Gmail SMTP.
 * Never logs SMTP credentials, OTP codes, or passwords.
 */
export async function sendMail({ to, subject, html, text, attachments }) {
  if (!to) {
    throw new Error("Recipient email address is required");
  }

  const transporter = getMailTransporter();
  const { user } = getMailerCredentials();

  return await transporter.sendMail({
    from: `"Mavix" <${user}>`,
    to,
    subject,
    text,
    html,
    ...(attachments?.length ? { attachments } : {}),
  });
}

export async function sendOtpEmail({ to, otp, purpose = "Verification", expiresMinutes = 5 }) {
  const template = buildOtpEmail({ otp, purpose, expiresMinutes });
  return await sendMail({ to, ...template });
}

export async function sendPasswordResetNoticeEmail({ to, resetLink = null }) {
  const template = buildPasswordResetNoticeEmail({ email: to, resetLink });
  return await sendMail({ to, ...template });
}

export async function sendWelcomeSecurityEmail({ to, displayName, username }) {
  const template = buildWelcomeSecurityEmail({ displayName, username });
  return await sendMail({ to, ...template });
}

export async function sendSecurityAlertEmail({ to, title, message }) {
  const template = buildSecurityAlertEmail({ title, message });
  return await sendMail({ to, ...template });
}

export async function sendSubscriptionInvoiceEmail({
  to,
  plan,
  attachmentPath,
  invoiceData = {},
}) {
  const template = buildSubscriptionInvoiceEmail({ plan, ...invoiceData });
  const filename = invoiceData?.invoiceNumber
    ? `${invoiceData.invoiceNumber}.pdf`
    : "mavix-invoice.pdf";
  const attachments = attachmentPath ? [{ filename, path: attachmentPath }] : [];
  return await sendMail({ to, ...template, attachments });
}
