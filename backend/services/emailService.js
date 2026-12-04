import fs from "fs/promises";
import {
  getEmailTransportInfo,
  getMailTransporter,
  getSenderAddress,
} from "../config/mailer.js";
import {
  buildOtpEmail,
  buildPasswordResetNoticeEmail,
  buildWelcomeSecurityEmail,
  buildSecurityAlertEmail,
  buildSubscriptionInvoiceEmail,
} from "../utils/emailTemplates.js";

async function encodeAttachmentsForApi(attachments = []) {
  const encoded = [];
  for (const att of attachments) {
    if (!att) continue;
    let contentBase64 = "";
    if (att.content && Buffer.isBuffer(att.content)) {
      contentBase64 = att.content.toString("base64");
    } else if (att.path) {
      const fileBuf = await fs.readFile(att.path);
      contentBase64 = fileBuf.toString("base64");
    }
    if (contentBase64) {
      encoded.push({
        filename: att.filename || "attachment.pdf",
        contentBase64,
      });
    }
  }
  return encoded;
}

async function postEmailApi(providerName, url, headers, payload) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    const err = new Error(
      `${providerName} email API failed (${res.status}): ${errText.slice(0, 180)}`
    );
    err.statusCode = 503;
    err.code = "EMAIL_DELIVERY_FAILED";
    throw err;
  }

  return await res.json().catch(() => ({ ok: true }));
}

async function sendViaBrevo({ apiKey, fromEmail, to, subject, html, text, attachments }) {
  const encodedAttachments = await encodeAttachmentsForApi(attachments);
  return await postEmailApi(
    "Brevo",
    "https://api.brevo.com/v3/smtp/email",
    { "api-key": apiKey, Accept: "application/json" },
    {
      sender: { name: "Mavix", email: fromEmail },
      to: [{ email: to }],
      subject,
      htmlContent: html || text,
      ...(text ? { textContent: text } : {}),
      ...(encodedAttachments.length > 0
        ? {
            attachment: encodedAttachments.map((a) => ({
              name: a.filename,
              content: a.contentBase64,
            })),
          }
        : {}),
    }
  );
}

async function sendViaResend({ apiKey, fromEmail, to, subject, html, text, attachments }) {
  const encodedAttachments = await encodeAttachmentsForApi(attachments);
  return await postEmailApi(
    "Resend",
    "https://api.resend.com/emails",
    { Authorization: `Bearer ${apiKey}` },
    {
      from: fromEmail.includes("<") ? fromEmail : `Mavix <${fromEmail}>`,
      to: [to],
      subject,
      html: html || undefined,
      text: text || undefined,
      ...(encodedAttachments.length > 0
        ? {
            attachments: encodedAttachments.map((a) => ({
              filename: a.filename,
              content: a.contentBase64,
            })),
          }
        : {}),
    }
  );
}

async function sendViaSendgrid({ apiKey, fromEmail, to, subject, html, text, attachments }) {
  const encodedAttachments = await encodeAttachmentsForApi(attachments);
  const content = [];
  if (text) content.push({ type: "text/plain", value: text });
  if (html) content.push({ type: "text/html", value: html });

  return await postEmailApi(
    "SendGrid",
    "https://api.sendgrid.com/v3/mail/send",
    { Authorization: `Bearer ${apiKey}` },
    {
      personalizations: [{ to: [{ email: to }] }],
      from: { email: fromEmail, name: "Mavix" },
      subject,
      content,
      ...(encodedAttachments.length > 0
        ? {
            attachments: encodedAttachments.map((a) => ({
              filename: a.filename,
              content: a.contentBase64,
              type: "application/pdf",
              disposition: "attachment",
            })),
          }
        : {}),
    }
  );
}

async function sendViaWebhook({
  webhookUrl,
  webhookSecret,
  fromEmail,
  to,
  subject,
  html,
  text,
  attachments,
}) {
  const encodedAttachments = await encodeAttachmentsForApi(attachments);
  return await postEmailApi(
    "Email webhook",
    webhookUrl,
    webhookSecret ? { "x-email-webhook-secret": webhookSecret } : {},
    {
      to,
      from: fromEmail || undefined,
      subject,
      html,
      text,
      attachments: encodedAttachments,
    }
  );
}

function normalizeSmtpError(smtpErr) {
  const code = smtpErr?.code || "";
  const msg = String(smtpErr?.message || "");
  const isNetworkBlockOrTimeout =
    code === "ETIMEDOUT" ||
    code === "ESOCKET" ||
    code === "ECONNECTION" ||
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    /timeout/i.test(msg);

  if (isNetworkBlockOrTimeout) {
    const err = new Error(
      "Email OTP delivery timed out because outbound SMTP (ports 465/587) is blocked or unreachable on this server. Configure BREVO_API_KEY, RESEND_API_KEY, SENDGRID_API_KEY, or EMAIL_WEBHOOK_URL in backend environment variables."
    );
    err.statusCode = 503;
    err.code = "EMAIL_DELIVERY_FAILED";
    return err;
  }

  return smtpErr;
}

/**
 * Reusable Mavix email sender.
 * Prefers HTTPS port-443 email providers (Brevo / Resend / SendGrid / Webhook)
 * when configured so cloud hosts blocking outbound SMTP work reliably, and falls
 * back to Nodemailer SMTP with short timeouts. Never logs secrets or OTPs.
 */
export async function sendMail({ to, subject, html, text, attachments }) {
  if (!to) {
    throw new Error("Recipient email address is required");
  }

  const info = getEmailTransportInfo();
  const fromEmail = getSenderAddress();

  if (info.hasBrevo) {
    return await sendViaBrevo({
      apiKey: info.brevoApiKey,
      fromEmail,
      to,
      subject,
      html,
      text,
      attachments,
    });
  }

  if (info.hasResend) {
    return await sendViaResend({
      apiKey: info.resendApiKey,
      fromEmail,
      to,
      subject,
      html,
      text,
      attachments,
    });
  }

  if (info.hasSendgrid) {
    return await sendViaSendgrid({
      apiKey: info.sendgridApiKey,
      fromEmail,
      to,
      subject,
      html,
      text,
      attachments,
    });
  }

  if (info.hasWebhook) {
    return await sendViaWebhook({
      webhookUrl: info.webhookUrl,
      webhookSecret: info.webhookSecret,
      fromEmail,
      to,
      subject,
      html,
      text,
      attachments,
    });
  }

  const transporter = getMailTransporter();
  try {
    return await transporter.sendMail({
      from: fromEmail ? `"Mavix" <${fromEmail}>` : undefined,
      to,
      subject,
      text,
      html,
      ...(attachments?.length ? { attachments } : {}),
    });
  } catch (smtpErr) {
    throw normalizeSmtpError(smtpErr);
  }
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
