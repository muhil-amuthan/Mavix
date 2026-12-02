import crypto from "crypto";
import { getRazorpayClient } from "../config/razorpay.js";
import Transaction from "../modals/Transaction.js";
import Subscription from "../modals/Subscription.js";
import SubscriptionHistory from "../modals/SubscriptionHistory.js";
import User from "../modals/user.js";
import { generateInvoice } from "../utils/invoiceGenerator.js";
import sendInvoiceMail from "../utils/sendInvoiceMail.js";
import { isMailerConfigured } from "../config/mailer.js";
import {
  formatIstDateTime,
  getIstDateKey,
  isWithinPaymentWindow,
} from "../utils/istTime.js";
import {
  DEFAULT_SUBSCRIPTION_PLANS,
  getAllPlans,
  resolvePlanFromDb,
} from "./planService.js";

export const SUBSCRIPTION_PLANS = DEFAULT_SUBSCRIPTION_PLANS;

export function resolvePlan(planInput) {
  const key = typeof planInput === "string" ? planInput.trim().toUpperCase() : "";
  return SUBSCRIPTION_PLANS[key] || null;
}

export { getAllPlans };

function timingSafeEqualHex(a, b) {
  if (!a || !b || typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(
      Buffer.from(a, "utf8"),
      Buffer.from(b, "utf8")
    );
  } catch {
    return false;
  }
}

export function buildInvoiceNumber(orderId) {
  const datePart = getIstDateKey(new Date()).replace(/-/g, "");
  const suffix = String(orderId || crypto.randomBytes(4).toString("hex"))
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(-8)
    .toUpperCase();
  return `MVX-INV-${datePart}-${suffix}`;
}

/**
 * Verifies Razorpay Checkout signature:
 * HMAC-SHA256(`${razorpayOrderId}|${razorpayPaymentId}`, RAZORPAY_KEY_SECRET)
 */
export function verifyRazorpayPaymentSignature({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  secret = process.env.RAZORPAY_KEY_SECRET,
}) {
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature || !secret) {
    return false;
  }

  const expected = crypto
    .createHmac("sha256", secret.trim())
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest("hex");

  return timingSafeEqualHex(expected, razorpaySignature.trim());
}

/**
 * Verifies Razorpay Webhook signature against raw request Buffer:
 * HMAC-SHA256(rawBody, RAZORPAY_WEBHOOK_SECRET)
 */
export function verifyRazorpayWebhookSignature({
  rawBody,
  signature,
  webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET,
}) {
  if (!rawBody || !signature || !webhookSecret || webhookSecret.startsWith("your_")) {
    return false;
  }

  const expected = crypto
    .createHmac("sha256", webhookSecret.trim())
    .update(rawBody)
    .digest("hex");

  return timingSafeEqualHex(expected, String(signature).trim());
}

/**
 * Creates a real Razorpay order (Test Mode) using server-side plan pricing,
 * strictly within the 10:00 AM – 11:00 AM IST window.
 */
export async function createRazorpayOrder({ user, planName }) {
  if (!isWithinPaymentWindow(new Date())) {
    const err = new Error(
      "Payments are allowed only between 10:00 AM and 11:00 AM IST."
    );
    err.statusCode = 403;
    err.code = "PAYMENT_WINDOW_CLOSED";
    throw err;
  }

  const selectedPlan =
    (await resolvePlanFromDb(planName)) || resolvePlan(planName);
  if (!selectedPlan) {
    const err = new Error("Invalid subscription plan selected");
    err.statusCode = 400;
    throw err;
  }

  const razorpay = getRazorpayClient();
  const shortUid = String(user._id).slice(-8);
  const receipt = `mvx_${shortUid}_${Date.now()}`.slice(0, 40);

  const order = await razorpay.orders.create({
    amount: selectedPlan.amountPaise,
    currency: "INR",
    receipt,
    notes: {
      userId: String(user._id),
      plan: selectedPlan.name,
    },
  });

  const transaction = await Transaction.create({
    userId: user._id,
    plan: selectedPlan.name,
    amount: selectedPlan.priceInr,
    amountPaise: selectedPlan.amountPaise,
    currency: order.currency || "INR",
    razorpayOrderId: order.id,
    transactionId: order.id,
    status: "CREATED",
    tweetLimit: selectedPlan.tweetLimit,
  });

  return {
    order,
    transaction,
    plan: selectedPlan,
    keyId: process.env.RAZORPAY_KEY_ID.trim(),
  };
}

/**
 * Activates a subscription, records history, and generates/emails the invoice
 * idempotently so duplicates are impossible even under concurrent callbacks/webhooks.
 */
async function activateUserSubscription({
  tx,
  userId,
  plan,
  razorpayOrderId,
  razorpayPaymentId,
}) {
  const selectedPlan = (await resolvePlanFromDb(plan)) || resolvePlan(plan);
  if (!selectedPlan) {
    throw new Error("Invalid subscription plan");
  }

  const startDate = tx?.subscriptionStartDate
    ? new Date(tx.subscriptionStartDate)
    : new Date();
  const endDate = tx?.subscriptionEndDate
    ? new Date(tx.subscriptionEndDate)
    : new Date(
        startDate.getTime() + selectedPlan.durationDays * 24 * 60 * 60 * 1000
      );

  const subscription = await Subscription.findOneAndUpdate(
    { userId },
    {
      $set: {
        userId,
        plan: selectedPlan.name,
        tweetLimit: selectedPlan.tweetLimit,
        tweetsUsed: 0,
        startDate,
        endDate,
        orderId: razorpayOrderId,
        paymentId: razorpayPaymentId,
        status: "ACTIVE",
      },
    },
    { upsert: true, new: true }
  );

  const existingUser = await User.findById(userId);
  const badgeUpdate = {};
  if (selectedPlan.name === "GOLD" && existingUser?.verifiedBadge === "none") {
    badgeUpdate.verifiedBadge = "gold";
  } else if (
    selectedPlan.name !== "GOLD" &&
    existingUser?.verifiedBadge === "gold" &&
    !existingUser?.isVerified
  ) {
    badgeUpdate.verifiedBadge = "none";
  }

  const updatedUser = await User.findByIdAndUpdate(
    userId,
    {
      $set: {
        subscription: selectedPlan.name.toLowerCase(),
        tweetsThisMonth: 0,
        tweetQuotaResetAt: endDate,
        subscriptionExpiry: endDate,
        ...badgeUpdate,
      },
    },
    { new: true }
  ).select("-password");

  const invoiceNumber =
    tx?.invoiceNumber || buildInvoiceNumber(razorpayOrderId);

  // Record subscription history once per order
  const existingHistory = await SubscriptionHistory.findOne({
    userId,
    razorpayOrderId,
  });
  if (!existingHistory) {
    await SubscriptionHistory.updateMany(
      { userId, status: "ACTIVE" },
      { $set: { status: "UPGRADED" } }
    );
    await SubscriptionHistory.create({
      userId,
      plan: selectedPlan.name,
      priceInr: selectedPlan.priceInr,
      tweetLimit: selectedPlan.tweetLimit,
      startDate,
      endDate,
      status: "ACTIVE",
      transactionId: razorpayPaymentId,
      razorpayOrderId,
      razorpayPaymentId,
      invoiceNumber,
      source: "razorpay",
    });
  }

  let invoicePath = tx?.invoicePath || null;

  // Generate PDF invoice once (idempotent)
  try {
    if (!tx?.invoiceGeneratedAt || !invoicePath) {
      invoicePath = await generateInvoice({
        invoiceNumber,
        user: updatedUser,
        userId,
        plan: selectedPlan.name,
        amountInr: selectedPlan.priceInr,
        razorpayOrderId,
        razorpayPaymentId,
        paymentDate: tx?.verifiedAt || startDate,
        startDate,
        endDate,
        tweetLimit: selectedPlan.tweetLimit,
      });

      if (tx?._id) {
        await Transaction.updateOne(
          { _id: tx._id, invoiceGeneratedAt: null },
          {
            $set: {
              invoiceNumber,
              invoicePath,
              invoiceGeneratedAt: new Date(),
              subscriptionStartDate: startDate,
              subscriptionEndDate: endDate,
              tweetLimit: selectedPlan.tweetLimit,
            },
          }
        );
      }
    }

    // Atomically claim email send so duplicate emails are never dispatched
    if (updatedUser?.email && isMailerConfigured() && tx?._id) {
      const emailLock = await Transaction.findOneAndUpdate(
        { _id: tx._id, invoiceEmailSentAt: null },
        { $set: { invoiceEmailSentAt: new Date() } },
        { new: true }
      );

      if (emailLock) {
        const tweetLimitText =
          selectedPlan.tweetLimit === -1
            ? "Unlimited tweets / month"
            : `${selectedPlan.tweetLimit} tweets / month`;

        await sendInvoiceMail(updatedUser.email, invoicePath, selectedPlan.label, {
          invoiceNumber,
          customerName: updatedUser.displayName,
          customerEmail: updatedUser.email,
          username: updatedUser.username,
          amountInr: selectedPlan.priceInr,
          transactionId: razorpayPaymentId,
          orderId: razorpayOrderId,
          paymentDateText: formatIstDateTime(tx?.verifiedAt || startDate),
          startDateText: formatIstDateTime(startDate),
          renewalDateText: formatIstDateTime(endDate),
          tweetLimitText,
        });
      }
    }
  } catch (mailErr) {
    console.error("Invoice generation/email warning:", mailErr.message);
  }

  return { subscription, user: updatedUser, invoiceNumber, invoicePath };
}

/**
 * Revalidates IST window, atomically locks transaction, verifies signature,
 * fetches live Razorpay payment/order status, prevents duplicates, and activates subscription.
 */
export async function verifyAndCapturePayment({
  user,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
}) {
  if (!isWithinPaymentWindow(new Date())) {
    const err = new Error(
      "Payments are allowed only between 10:00 AM and 11:00 AM IST."
    );
    err.statusCode = 403;
    err.code = "PAYMENT_WINDOW_CLOSED";
    throw err;
  }

  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    const err = new Error(
      "razorpay_order_id, razorpay_payment_id, and razorpay_signature are required"
    );
    err.statusCode = 400;
    throw err;
  }

  const existingTx = await Transaction.findOne({ razorpayOrderId });
  if (!existingTx) {
    const err = new Error("Order transaction not found");
    err.statusCode = 404;
    throw err;
  }

  if (String(existingTx.userId) !== String(user._id)) {
    const err = new Error("Order does not belong to the authenticated user");
    err.statusCode = 403;
    throw err;
  }

  if (existingTx.status === "CAPTURED" || existingTx.status === "SUCCESS") {
    const err = new Error("Payment has already been verified and processed");
    err.statusCode = 409;
    throw err;
  }

  const duplicatePayment = await Transaction.findOne({
    razorpayPaymentId,
    status: { $in: ["CAPTURED", "SUCCESS"] },
  });
  if (duplicatePayment) {
    const err = new Error("Duplicate payment ID detected");
    err.statusCode = 409;
    throw err;
  }

  // Atomic lock prevents concurrent requests from processing the same order twice
  const tx = await Transaction.findOneAndUpdate(
    {
      _id: existingTx._id,
      status: { $in: ["CREATED", "FAILED", "CANCELLED"] },
    },
    { $set: { status: "PROCESSING" } },
    { new: true }
  );

  if (!tx) {
    const err = new Error("Payment is already being processed or has completed");
    err.statusCode = 409;
    throw err;
  }

  // 1. Server-side HMAC-SHA256 signature verification
  const isSignatureValid = verifyRazorpayPaymentSignature({
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
  });

  if (!isSignatureValid) {
    tx.status = "FAILED";
    tx.razorpayPaymentId = razorpayPaymentId;
    tx.failureReason = "Invalid Razorpay payment signature";
    await tx.save();

    const err = new Error("Invalid payment signature");
    err.statusCode = 400;
    throw err;
  }

  // 2. Verify live payment & order status directly with Razorpay SDK
  const razorpay = getRazorpayClient();
  let payment;
  try {
    payment = await razorpay.payments.fetch(razorpayPaymentId);
  } catch (fetchErr) {
    tx.status = "FAILED";
    tx.razorpayPaymentId = razorpayPaymentId;
    tx.failureReason = fetchErr?.message || "Failed to fetch payment from Razorpay";
    await tx.save();
    throw fetchErr;
  }

  if (!payment || payment.order_id !== razorpayOrderId) {
    tx.status = "FAILED";
    tx.razorpayPaymentId = razorpayPaymentId;
    tx.failureReason = "Payment order mismatch with Razorpay";
    await tx.save();

    const err = new Error("Payment order mismatch");
    err.statusCode = 400;
    throw err;
  }

  if (Number(payment.amount) !== tx.amountPaise || payment.currency !== "INR") {
    tx.status = "FAILED";
    tx.razorpayPaymentId = razorpayPaymentId;
    tx.failureReason = "Payment amount or currency mismatch";
    await tx.save();

    const err = new Error("Payment amount mismatch");
    err.statusCode = 400;
    throw err;
  }

  if (payment.status === "authorized") {
    payment = await razorpay.payments.capture(
      razorpayPaymentId,
      tx.amountPaise,
      "INR"
    );
  }

  if (payment.status !== "captured") {
    tx.status = "FAILED";
    tx.razorpayPaymentId = razorpayPaymentId;
    tx.failureReason = `Payment status is ${payment.status}, expected captured`;
    await tx.save();

    const err = new Error(`Payment not captured (status: ${payment.status})`);
    err.statusCode = 400;
    throw err;
  }

  // 3. Persist captured transaction and activate subscription
  const selectedPlan =
    (await resolvePlanFromDb(tx.plan)) || resolvePlan(tx.plan);
  const startDate = new Date();
  const endDate = new Date(
    startDate.getTime() +
      (selectedPlan?.durationDays || 30) * 24 * 60 * 60 * 1000
  );
  const invoiceNumber = buildInvoiceNumber(razorpayOrderId);

  tx.status = "CAPTURED";
  tx.razorpayPaymentId = razorpayPaymentId;
  tx.razorpaySignature = razorpaySignature;
  tx.transactionId = razorpayPaymentId;
  tx.failureReason = null;
  tx.verifiedAt = startDate;
  tx.invoiceNumber = invoiceNumber;
  tx.subscriptionStartDate = startDate;
  tx.subscriptionEndDate = endDate;
  tx.tweetLimit = selectedPlan?.tweetLimit ?? tx.tweetLimit;
  await tx.save();

  const { subscription, user: updatedUser } = await activateUserSubscription({
    tx,
    userId: tx.userId,
    plan: tx.plan,
    razorpayOrderId,
    razorpayPaymentId,
  });

  const refreshedTx = await Transaction.findById(tx._id);

  return {
    verified: true,
    transaction: refreshedTx || tx,
    subscription,
    user: updatedUser,
  };
}

/**
 * Records a failed Razorpay checkout attempt without activating subscription.
 */
export async function recordFailedPayment({
  user,
  razorpayOrderId,
  razorpayPaymentId = null,
  reason = "Payment failed",
}) {
  if (!razorpayOrderId) {
    const err = new Error("razorpay_order_id is required");
    err.statusCode = 400;
    throw err;
  }

  const tx = await Transaction.findOne({ razorpayOrderId });
  if (!tx) {
    const err = new Error("Order transaction not found");
    err.statusCode = 404;
    throw err;
  }

  if (String(tx.userId) !== String(user._id)) {
    const err = new Error("Order does not belong to the authenticated user");
    err.statusCode = 403;
    throw err;
  }

  if (tx.status === "CAPTURED" || tx.status === "SUCCESS") {
    return { recorded: false, alreadyCaptured: true, transaction: tx };
  }

  tx.status = "FAILED";
  if (razorpayPaymentId) tx.razorpayPaymentId = razorpayPaymentId;
  tx.failureReason = String(reason).slice(0, 300);
  await tx.save();

  return { recorded: true, transaction: tx };
}

/**
 * Records a user-cancelled Razorpay checkout attempt safely.
 */
export async function recordCancelledPayment({
  user,
  razorpayOrderId,
  reason = "Payment cancelled by user",
}) {
  if (!razorpayOrderId) {
    const err = new Error("razorpay_order_id is required");
    err.statusCode = 400;
    throw err;
  }

  const tx = await Transaction.findOne({ razorpayOrderId });
  if (!tx) {
    const err = new Error("Order transaction not found");
    err.statusCode = 404;
    throw err;
  }

  if (String(tx.userId) !== String(user._id)) {
    const err = new Error("Order does not belong to the authenticated user");
    err.statusCode = 403;
    throw err;
  }

  if (tx.status === "CAPTURED" || tx.status === "SUCCESS") {
    return { recorded: false, alreadyCaptured: true, transaction: tx };
  }

  if (tx.status === "CREATED") {
    tx.status = "CANCELLED";
    tx.failureReason = String(reason).slice(0, 300);
    await tx.save();
  }

  return { recorded: true, transaction: tx };
}

/**
 * Processes verified Razorpay webhook events idempotently:
 * payment.captured, order.paid, payment.failed
 */
export async function processRazorpayWebhookEvent(eventPayload) {
  const event = eventPayload?.event;
  const paymentEntity = eventPayload?.payload?.payment?.entity;
  const orderEntity = eventPayload?.payload?.order?.entity;

  const orderId = paymentEntity?.order_id || orderEntity?.id;
  const paymentId = paymentEntity?.id || null;

  if (!orderId) {
    return { handled: false, reason: "Missing order_id in webhook payload" };
  }

  const tx = await Transaction.findOne({ razorpayOrderId: orderId });
  if (!tx) {
    return { handled: false, reason: "Order transaction not found in DB" };
  }

  if (event === "payment.captured" || event === "order.paid") {
    const locked = await Transaction.findOneAndUpdate(
      {
        _id: tx._id,
        status: { $in: ["CREATED", "FAILED", "CANCELLED"] },
      },
      { $set: { status: "PROCESSING" } },
      { new: true }
    );

    if (!locked) {
      return { handled: true, duplicate: true, event };
    }

    const selectedPlan =
      (await resolvePlanFromDb(locked.plan)) || resolvePlan(locked.plan);
    const startDate = new Date();
    const endDate = new Date(
      startDate.getTime() +
        (selectedPlan?.durationDays || 30) * 24 * 60 * 60 * 1000
    );

    locked.status = "CAPTURED";
    if (paymentId) {
      locked.razorpayPaymentId = paymentId;
      locked.transactionId = paymentId;
    }
    locked.failureReason = null;
    locked.verifiedAt = startDate;
    locked.invoiceNumber = locked.invoiceNumber || buildInvoiceNumber(orderId);
    locked.subscriptionStartDate = startDate;
    locked.subscriptionEndDate = endDate;
    locked.tweetLimit = selectedPlan?.tweetLimit ?? locked.tweetLimit;
    await locked.save();

    await activateUserSubscription({
      tx: locked,
      userId: locked.userId,
      plan: locked.plan,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId || orderId,
    });

    return { handled: true, activated: true, event };
  }

  if (event === "payment.failed") {
    if (tx.status === "CAPTURED" || tx.status === "SUCCESS") {
      return { handled: true, ignored: "already_captured", event };
    }

    tx.status = "FAILED";
    if (paymentId) tx.razorpayPaymentId = paymentId;
    tx.failureReason =
      paymentEntity?.error_description ||
      paymentEntity?.error_reason ||
      "Payment failed (webhook)";
    await tx.save();

    return { handled: true, failedRecorded: true, event };
  }

  return { handled: false, ignored: event };
}
