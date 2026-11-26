import PDFDocument from "pdfkit";
import fs from "fs";
import path from "path";

/**
 * Generates a PDF invoice on disk inside `backend/invoices/` and resolves
 * once the file stream finishes writing.
 */
export async function generateInvoice(userId, plan, amountInr, txnId) {
  const dir = path.resolve("invoices");
  fs.mkdirSync(dir, { recursive: true });

  const safeTxn = String(txnId).replace(/[^a-zA-Z0-9_-]/g, "_");
  const filePath = path.join(dir, `${safeTxn}.pdf`);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50 });
    const stream = fs.createWriteStream(filePath);

    stream.on("finish", () => resolve(filePath));
    stream.on("error", (err) => reject(err));

    doc.pipe(stream);

    doc.fontSize(22).text("Mavix Premium — Subscription Invoice");
    doc.moveDown();
    doc.fontSize(12);
    doc.text(`User ID: ${userId}`);
    doc.text(`Plan: ${plan}`);
    doc.text(`Amount Paid: INR ${amountInr}`);
    doc.text(`Payment / Transaction ID: ${txnId}`);
    doc.text(`Issued At: ${new Date().toUTCString()}`);
    doc.end();
  });
}
