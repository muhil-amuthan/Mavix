import fs from "fs";
import mongoose from "mongoose";
import {
  SUBSCRIPTION_PLANS,
  getAllPlans,
  createRazorpayOrder,
  verifyAndCapturePayment,
  recordFailedPayment,
  recordCancelledPayment,
  verifyRazorpayWebhookSignature,
  processRazorpayWebhookEvent,
  buildInvoiceNumber,
} from "../services/paymentService.js";
import { getPlanDetails } from "../services/planService.js";
import { generateInvoice } from "../utils/invoiceGenerator.js";
import { getWindowMetadata } from "../utils/istTime.js";
import { isUserAdmin } from "../utils/userSerializer.js";
import Transaction from "../modals/Transaction.js";
import User from "../modals/user.js";

/* ---------------- PAYMENT WINDOW STATUS ---------------- */
export const getPaymentWindowStatusController = (req, res) => {
  return res.json(getWindowMetadata("payment", new Date()));
};

/* ---------------- LIST PLANS ---------------- */
export const getPlansController = async (req, res) => {
  const includeFree = req.query?.includeFree === "true";
  try {
    const plans = await getAllPlans({ includeFree });
    return res.json(plans);
  } catch {
    return res.json(Object.values(SUBSCRIPTION_PLANS));
  }
};

/* ---------------- CREATE RAZORPAY ORDER ---------------- */
export const createOrderController = async (req, res) => {
  try {
    const { plan } = req.body || {};
    const result = await createRazorpayOrder({
      user: req.currentUser,
      planName: plan,
    });

    return res.status(201).json({
      order: result.order,
      orderId: result.order.id,
      amount: result.plan.priceInr,
      amountPaise: result.order.amount,
      currency: result.order.currency,
      keyId: result.keyId,
      plan: result.plan,
    });
  } catch (err) {
    console.error("Create Razorpay order error:", err.message);
    return res.status(err.statusCode || 500).json({
      error: err.message || "Failed to create Razorpay order",
      ...(err.code ? { code: err.code } : {}),
    });
  }
};

/* ---------------- VERIFY PAYMENT & ACTIVATE ---------------- */
export const verifyPaymentController = async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = req.body || {};

    const result = await verifyAndCapturePayment({
      user: req.currentUser,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
    });

    return res.status(200).json({
      verified: true,
      msg: "Payment verified and subscription activated",
      subscription: result.subscription,
      transaction: result.transaction,
      user: result.user,
    });
  } catch (err) {
    console.error("Verify Razorpay payment error:", err.message);
    return res.status(err.statusCode || 400).json({
      verified: false,
      error: err.message || "Payment verification failed",
      ...(err.code ? { code: err.code } : {}),
    });
  }
};

/* ---------------- RECORD PAYMENT FAILURE ---------------- */
export const paymentFailedController = async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, reason } = req.body || {};
    const result = await recordFailedPayment({
      user: req.currentUser,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      reason,
    });

    return res.status(200).json(result);
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      error: err.message || "Failed to record payment failure",
    });
  }
};

/* ---------------- RECORD PAYMENT CANCELLATION ---------------- */
export const paymentCancelledController = async (req, res) => {
  try {
    const { razorpay_order_id, reason } = req.body || {};
    const result = await recordCancelledPayment({
      user: req.currentUser,
      razorpayOrderId: razorpay_order_id,
      reason,
    });

    return res.status(200).json(result);
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      error: err.message || "Failed to record payment cancellation",
    });
  }
};

/* ---------------- USER TRANSACTIONS HISTORY ---------------- */
export const getMyTransactionsController = async (req, res) => {
  try {
    const transactions = await Transaction.find({
      userId: req.currentUser._id,
    })
      .sort({ createdAt: -1 })
      .limit(50);

    return res.json(transactions);
  } catch {
    return res.status(500).json({ error: "Failed to fetch transactions" });
  }
};

/* ---------------- DOWNLOAD INVOICE PDF ---------------- */
export const downloadInvoiceController = async (req, res) => {
  try {
    const { transactionId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(transactionId)) {
      return res.status(400).json({ error: "Invalid transaction ID" });
    }

    const tx = await Transaction.findById(transactionId);
    if (!tx) {
      return res.status(404).json({ error: "Transaction not found" });
    }

    const isOwner = String(tx.userId) === String(req.currentUser._id);
    if (!isOwner && !isUserAdmin(req.currentUser)) {
      return res
        .status(403)
        .json({ error: "You are not authorized to access this invoice" });
    }

    if (tx.status !== "CAPTURED" && tx.status !== "SUCCESS") {
      return res.status(400).json({
        error: "Invoice is available only for captured payments",
      });
    }

    let invoicePath = tx.invoicePath;
    if (!invoicePath || !fs.existsSync(invoicePath)) {
      const owner = await User.findById(tx.userId).select("-password");
      const planInfo = await getPlanDetails(tx.plan);
      const invoiceNumber =
        tx.invoiceNumber || buildInvoiceNumber(tx.razorpayOrderId);

      invoicePath = await generateInvoice({
        invoiceNumber,
        user: owner || req.currentUser,
        userId: tx.userId,
        plan: tx.plan,
        amountInr: tx.amount,
        razorpayOrderId: tx.razorpayOrderId,
        razorpayPaymentId: tx.razorpayPaymentId || tx.transactionId,
        paymentDate: tx.verifiedAt || tx.createdAt,
        startDate: tx.subscriptionStartDate || tx.verifiedAt || tx.createdAt,
        endDate: tx.subscriptionEndDate || null,
        tweetLimit: tx.tweetLimit ?? planInfo.tweetLimit,
      });

      tx.invoiceNumber = invoiceNumber;
      tx.invoicePath = invoicePath;
      tx.invoiceGeneratedAt = tx.invoiceGeneratedAt || new Date();
      await tx.save();
    }

    const filename = `${tx.invoiceNumber || "mavix-invoice"}.pdf`;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    return fs.createReadStream(invoicePath).pipe(res);
  } catch (err) {
    console.error("Invoice download error:", err.message);
    return res.status(500).json({ error: "Failed to download invoice" });
  }
};

/* ---------------- RAZORPAY WEBHOOK (RAW BODY) ---------------- */
export const razorpayWebhookController = async (req, res) => {
  try {
    if (
      !process.env.RAZORPAY_WEBHOOK_SECRET ||
      process.env.RAZORPAY_WEBHOOK_SECRET.startsWith("your_")
    ) {
      return res.status(503).json({
        error: "RAZORPAY_WEBHOOK_SECRET is not configured yet",
      });
    }

    const signature = req.headers["x-razorpay-signature"];
    const rawBody = req.body;

    if (!Buffer.isBuffer(rawBody)) {
      return res.status(400).json({ error: "Expected raw request body buffer" });
    }

    const valid = verifyRazorpayWebhookSignature({ rawBody, signature });
    if (!valid) {
      return res.status(400).json({ error: "Invalid Razorpay webhook signature" });
    }

    const payload = JSON.parse(rawBody.toString("utf8"));
    const outcome = await processRazorpayWebhookEvent(payload);

    return res.status(200).json({ received: true, ...outcome });
  } catch (err) {
    console.error("Razorpay webhook error:", err.message);
    return res.status(400).json({ error: "Webhook processing failed" });
  }
};
