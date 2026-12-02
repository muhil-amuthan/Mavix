/**
 * Real SMS OTP delivery service.
 * Supports Twilio REST API (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER / TWILIO_MESSAGING_SERVICE_SID)
 * or a configured SMS_WEBHOOK_URL. Never fakes or logs OTP codes in production/client responses.
 */

function readTwilioConfig() {
  const accountSid = String(process.env.TWILIO_ACCOUNT_SID || "").trim();
  const authToken = String(process.env.TWILIO_AUTH_TOKEN || "").trim();
  const fromNumber = String(process.env.TWILIO_PHONE_NUMBER || "").trim();
  const messagingServiceSid = String(
    process.env.TWILIO_MESSAGING_SERVICE_SID || ""
  ).trim();

  const validSid = accountSid && !accountSid.startsWith("your_");
  const validToken = authToken && !authToken.startsWith("your_");
  const validSender =
    (fromNumber && !fromNumber.startsWith("your_")) ||
    (messagingServiceSid && !messagingServiceSid.startsWith("your_"));

  return {
    configured: Boolean(validSid && validToken && validSender),
    accountSid,
    authToken,
    fromNumber,
    messagingServiceSid,
  };
}

function readWebhookConfig() {
  const url = String(process.env.SMS_WEBHOOK_URL || "").trim();
  const secret = String(process.env.SMS_WEBHOOK_SECRET || "").trim();
  return {
    configured: Boolean(url && !url.startsWith("your_")),
    url,
    secret,
  };
}

export function isSmsConfigured() {
  return readTwilioConfig().configured || readWebhookConfig().configured;
}

export async function sendSmsOtp({
  to,
  otp,
  purpose = "Verification",
  expiresMinutes = 5,
}) {
  if (!to) {
    const err = new Error("Recipient phone number is required");
    err.statusCode = 400;
    throw err;
  }

  const bodyText = `Mavix ${purpose}: Your verification code is ${otp}. Valid for ${expiresMinutes} minutes. Do not share this code.`;

  const twilio = readTwilioConfig();
  if (twilio.configured) {
    const params = new URLSearchParams();
    params.set("To", to);
    params.set("Body", bodyText);
    if (twilio.messagingServiceSid) {
      params.set("MessagingServiceSid", twilio.messagingServiceSid);
    } else {
      params.set("From", twilio.fromNumber);
    }

    const authHeader = Buffer.from(
      `${twilio.accountSid}:${twilio.authToken}`
    ).toString("base64");

    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
        twilio.accountSid
      )}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${authHeader}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
      }
    );

    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      const err = new Error(
        payload?.message || "Failed to deliver SMS OTP via Twilio"
      );
      err.statusCode = 502;
      throw err;
    }

    const data = await response.json().catch(() => ({}));
    return { delivered: true, provider: "twilio", sid: data?.sid || null };
  }

  const webhook = readWebhookConfig();
  if (webhook.configured) {
    const headers = { "Content-Type": "application/json" };
    if (webhook.secret) {
      headers["Authorization"] = `Bearer ${webhook.secret}`;
    }
    const response = await fetch(webhook.url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        to,
        message: bodyText,
        otp,
        purpose,
        expiresMinutes,
      }),
    });

    if (!response.ok) {
      const err = new Error("Failed to deliver SMS OTP via SMS gateway");
      err.statusCode = 502;
      throw err;
    }
    return { delivered: true, provider: "webhook" };
  }

  const err = new Error(
    "SMS delivery service is not configured. Configure TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_PHONE_NUMBER in backend/.env."
  );
  err.statusCode = 503;
  err.code = "SMS_NOT_CONFIGURED";
  throw err;
}
