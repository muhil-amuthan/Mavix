function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function wrapMavixTemplate({ title, previewText, bodyHtml }) {
  const safeTitle = escapeHtml(title);
  const safePreview = escapeHtml(previewText);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#050B1A;font-family:'Plus Jakarta Sans',Arial,Helvetica,sans-serif;color:#F8FAFF;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safePreview}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#050B1A;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#0B132B;border:1px solid #1E2E54;border-radius:16px;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="padding:24px 28px;background:linear-gradient(135deg,#050B1A 0%,#101D3D 100%);border-bottom:1px solid #1E2E54;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <span style="display:inline-block;font-size:24px;font-weight:800;letter-spacing:-0.02em;color:#F8FAFF;">
                      Mav<span style="color:#00B8FF;">ix</span>
                    </span>
                    <div style="font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#8E9EC2;margin-top:4px;">
                      Connect &middot; Share &middot; Explore
                    </div>
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:rgba(0,184,255,0.12);border:1px solid rgba(0,184,255,0.35);color:#00B8FF;font-size:11px;font-weight:700;">
                      Security &amp; Alerts
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding:28px;">
              ${bodyHtml}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:20px 28px;background-color:#070E22;border-top:1px solid #1A2847;font-size:12px;color:#8E9EC2;line-height:1.5;">
              <div>You received this email regarding your <strong style="color:#F8FAFF;">Mavix</strong> account.</div>
              <div style="margin-top:4px;color:#6E80A8;">More than just tweets &bull; Automated security notification — please do not reply.</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildOtpEmail({ otp, purpose = "Verification", expiresMinutes = 5 }) {
  const safePurpose = escapeHtml(purpose);
  const safeOtp = escapeHtml(otp);
  const subject = `Mavix ${purpose} Code`;

  const html = wrapMavixTemplate({
    title: subject,
    previewText: `Your Mavix verification code is valid for ${expiresMinutes} minutes.`,
    bodyHtml: `
      <h1 style="margin:0 0 12px 0;font-size:22px;font-weight:800;color:#F8FAFF;">${safePurpose}</h1>
      <p style="margin:0 0 20px 0;font-size:15px;line-height:1.6;color:#C7D3EB;">
        Use the one-time verification code below to continue on Mavix. This code expires in
        <strong style="color:#00B8FF;">${expiresMinutes} minutes</strong>.
      </p>

      <div style="margin:24px 0;padding:20px;border-radius:14px;background-color:#050B1A;border:1px solid rgba(0,184,255,0.4);text-align:center;">
        <div style="font-size:32px;font-weight:800;letter-spacing:0.28em;color:#00B8FF;font-family:monospace;">
          ${safeOtp}
        </div>
      </div>

      <p style="margin:0;font-size:13px;line-height:1.6;color:#8E9EC2;">
        Never share this code with anyone. If you did not request this verification code, you can safely ignore this email.
      </p>
    `,
  });

  const text = `Mavix ${purpose}\n\nYour verification code is: ${otp}\nThis code expires in ${expiresMinutes} minutes.\nNever share this code with anyone.`;

  return { subject, html, text };
}

export function buildPasswordResetNoticeEmail({ email, resetLink = null }) {
  const safeEmail = escapeHtml(email);
  const subject = "Mavix Password Reset Request";
  const timestamp = new Date().toUTCString();

  const actionBlock = resetLink
    ? `<div style="margin:24px 0;text-align:center;">
         <a href="${escapeHtml(resetLink)}" style="display:inline-block;padding:12px 26px;border-radius:999px;background:linear-gradient(135deg,#00B8FF,#7047FF);color:#FFFFFF;font-weight:700;font-size:14px;text-decoration:none;">
           Reset Your Password
         </a>
       </div>`
    : `<div style="margin:20px 0;padding:16px;border-radius:12px;background-color:#050B1A;border:1px solid #1E2E54;font-size:13px;color:#C7D3EB;">
         A password reset email has been dispatched via Firebase Authentication to <strong style="color:#00B8FF;">${safeEmail}</strong>. Check your inbox (and spam folder) for the reset link.
       </div>`;

  const html = wrapMavixTemplate({
    title: subject,
    previewText: "A password reset was requested for your Mavix account.",
    bodyHtml: `
      <h1 style="margin:0 0 12px 0;font-size:22px;font-weight:800;color:#F8FAFF;">Password Reset Requested</h1>
      <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#C7D3EB;">
        We received a request to reset the password for your Mavix account (<strong style="color:#F8FAFF;">${safeEmail}</strong>) at ${escapeHtml(timestamp)}.
      </p>
      ${actionBlock}
      <p style="margin:0;font-size:13px;line-height:1.6;color:#8E9EC2;">
        If you did not initiate this password reset, no changes have been made yet, and we recommend reviewing your account security immediately.
      </p>
    `,
  });

  const text = resetLink
    ? `Mavix Password Reset Request\n\nA password reset was requested for ${email} at ${timestamp}.\nReset your password here: ${resetLink}\nIf you did not request this, ignore this email.`
    : `Mavix Password Reset Request\n\nA password reset was requested for ${email} at ${timestamp} via Firebase Authentication. Check your inbox for the reset link.\nIf you did not request this, secure your account immediately.`;

  return { subject, html, text };
}

export function buildWelcomeSecurityEmail({ displayName, username }) {
  const safeName = escapeHtml(displayName || username || "there");
  const safeUsername = escapeHtml(username || "user");
  const subject = "Welcome to Mavix — Connect. Share. Explore.";

  const html = wrapMavixTemplate({
    title: subject,
    previewText: "Your Mavix account is ready.",
    bodyHtml: `
      <h1 style="margin:0 0 12px 0;font-size:22px;font-weight:800;color:#F8FAFF;">Welcome to Mavix, ${safeName}!</h1>
      <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#C7D3EB;">
        Your account <strong style="color:#00B8FF;">@${safeUsername}</strong> is now active. Connect with people, share your thoughts, and explore conversations across Mavix.
      </p>
      <div style="margin:20px 0;padding:16px;border-radius:12px;background-color:#050B1A;border:1px solid #1E2E54;font-size:13px;color:#8E9EC2;">
        <strong style="color:#F8FAFF;">Security notice:</strong> If you did not create this account, please reset your password immediately.
      </div>
    `,
  });

  const text = `Welcome to Mavix, ${displayName || username}!\n\nYour account @${username} is now active. Connect. Share. Explore.`;

  return { subject, html, text };
}

export function buildSecurityAlertEmail({ title, message }) {
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  const subject = `Mavix Security Alert: ${title}`;

  const html = wrapMavixTemplate({
    title: subject,
    previewText: title,
    bodyHtml: `
      <h1 style="margin:0 0 12px 0;font-size:22px;font-weight:800;color:#F8FAFF;">${safeTitle}</h1>
      <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#C7D3EB;">
        ${safeMessage}
      </p>
      <p style="margin:0;font-size:13px;color:#8E9EC2;">
        Timestamp: ${escapeHtml(new Date().toUTCString())}
      </p>
    `,
  });

  const text = `${subject}\n\n${message}\nTimestamp: ${new Date().toUTCString()}`;

  return { subject, html, text };
}

export function buildSubscriptionInvoiceEmail({
  plan = "Premium",
  invoiceNumber = null,
  customerName = null,
  customerEmail = null,
  username = null,
  amountInr = null,
  transactionId = null,
  orderId = null,
  paymentDateText = null,
  startDateText = null,
  renewalDateText = null,
  tweetLimitText = null,
} = {}) {
  const safePlan = escapeHtml(plan);
  const subject = invoiceNumber
    ? `Mavix ${plan} Subscription Invoice (${invoiceNumber})`
    : `Mavix ${plan} Subscription Activated`;

  const rows = [
    invoiceNumber ? ["Invoice Number", invoiceNumber] : null,
    customerName ? ["Customer Name", customerName] : null,
    username ? ["Username", `@${username}`] : null,
    customerEmail ? ["Account Email", customerEmail] : null,
    ["Plan", `Mavix ${plan}`],
    amountInr !== null && amountInr !== undefined
      ? ["Amount Paid", `INR ${amountInr}`]
      : null,
    transactionId ? ["Transaction ID", transactionId] : null,
    orderId ? ["Razorpay Order ID", orderId] : null,
    paymentDateText ? ["Payment Date", paymentDateText] : null,
    startDateText ? ["Subscription Start", startDateText] : null,
    renewalDateText ? ["Renewal / Expiry Date", renewalDateText] : null,
    tweetLimitText ? ["Monthly Tweet Limit", tweetLimitText] : null,
  ].filter(Boolean);

  const detailsTableHtml = rows
    .map(
      ([label, val]) => `
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #1E2E54;color:#8E9EC2;font-size:13px;">${escapeHtml(
            label
          )}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #1E2E54;color:#F8FAFF;font-size:13px;font-weight:600;text-align:right;">${escapeHtml(
            val
          )}</td>
        </tr>`
    )
    .join("");

  const html = wrapMavixTemplate({
    title: subject,
    previewText: `Your Mavix ${plan} subscription is now active.`,
    bodyHtml: `
      <h1 style="margin:0 0 12px 0;font-size:22px;font-weight:800;color:#F8FAFF;">Subscription Invoice &amp; Confirmation</h1>
      <p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;color:#C7D3EB;">
        Thank you for upgrading to <strong style="color:#00B8FF;">Mavix ${safePlan}</strong>. Your payment has been verified and your PDF invoice is attached to this email.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#050B1A;border:1px solid #1E2E54;border-radius:12px;overflow:hidden;margin-bottom:18px;">
        ${detailsTableHtml}
      </table>
      <p style="margin:0;font-size:12px;color:#8E9EC2;">
        Razorpay Test Mode transaction. Please keep this invoice for your subscription records.
      </p>
    `,
  });

  const textLines = [
    `Mavix ${plan} Subscription Activated`,
    "",
    ...rows.map(([label, val]) => `${label}: ${val}`),
    "",
    "Please find your PDF invoice attached.",
  ];

  return { subject, html, text: textLines.join("\n") };
}
