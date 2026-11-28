import {
  SUBSCRIPTION_PLANS,
  getAllPlans,
  createRazorpayOrder,
  verifyAndCapturePayment,
  recordFailedPayment,
  verifyRazorpayWebhookSignature,
  processRazorpayWebhookEvent,
} from "../services/paymentService.js";
import Transaction from "../modals/Transaction.js";

/* ---------------- LIST PLANS ---------------- */
export const getPlansController = async (req, res) => {
  try {
    const plans = await getAllPlans();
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

/* ---------------- USER TRANSACTIONS HISTORY ---------------- */
export const getMyTransactionsController = async (req, res) => {
  try {
    const transactions = await Transaction.find({
      userId: req.currentUser._id,
    })
      .sort({ createdAt: -1 })
      .limit(20);

    return res.json(transactions);
  } catch (err) {
    return res.status(500).json({ error: "Failed to fetch transactions" });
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
