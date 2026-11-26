import { sendSubscriptionInvoiceEmail } from "../services/emailService.js";

const sendInvoiceMail = async (email, path, plan = "Premium") => {
  return await sendSubscriptionInvoiceEmail({
    to: email,
    plan,
    attachmentPath: path,
  });
};

export default sendInvoiceMail;
