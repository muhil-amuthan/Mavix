import { sendSubscriptionInvoiceEmail } from "../services/emailService.js";

const sendInvoiceMail = async (
  email,
  attachmentPath,
  plan = "Premium",
  invoiceData = {}
) => {
  return await sendSubscriptionInvoiceEmail({
    to: email,
    plan,
    attachmentPath,
    invoiceData,
  });
};

export default sendInvoiceMail;
