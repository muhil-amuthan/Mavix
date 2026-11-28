import crypto from "crypto";
import { getRazorpayClient } from "../config/razorpay.js";
import Transaction from "../modals/Transaction.js";
import Subscription from "../modals/Subscription.js";
import User from "../modals/user.js";
import { generateInvoice } from "../utils/invoiceGenerator.js";
import sendInvoiceMail from "../utils/sendInvoiceMail.js";
import { isMailerConfigured } from "../config/mailer.js";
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
 * and records a CREATED Transaction document in MongoDB.
 */
export async function createRazorpayOrder({ user, planName }) {
  const selectedPlan = (await resolvePlanFromDb(planName)) || resolvePlan(planName);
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
  });

  return {
    order,
    transaction,
    plan: selectedPlan,
    keyId: process.env.RAZORPAY_KEY_ID.trim(),
  };
}

/**
 * Activates a subscription + user quota + sends invoice email safely.
 * Guarded so it is only called after verified payment capture.
 */
async function activateUserSubscription({
  userId,
  plan,
  razorpayOrderId,
  razorpayPaymentId,
}) {
  const selectedPlan = (await resolvePlanFromDb(plan)) || resolvePlan(plan);
  if (!selectedPlan) {
    throw new Error("Invalid subscription plan");
  }

  const startDate = new Date();
  const endDate = new Date(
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
        subscriptionExpiry: endDate,
        ...badgeUpdate,
      },
    },
    { new: true }
  ).select("-password");

  // Generate PDF invoice & send email non-blockingly
  try {
    const invoicePath = await generateInvoice(
      userId,
      selectedPlan.name,
      selectedPlan.priceInr,
      razorpayPaymentId
    );
    if (updatedUser?.email && isMailerConfigured()) {
      await sendInvoiceMail(updatedUser.email, invoicePath, selectedPlan.label);
    }
  } catch (mailErr) {
    console.error("Invoice generation/email warning:", mailErr.message);
  }

  return { subscription, user: updatedUser };
}

/**
 * Verifies signature + fetches live Razorpay payment/order status +
 * prevents duplicate processing + activates subscription in MongoDB.
 */
export async function verifyAndCapturePayment({
  user,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
}) {
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    const err = new Error(
      "razorpay_order_id, razorpay_payment_id, and razorpay_signature are required"
    );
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
  let payment = await razorpay.payments.fetch(razorpayPaymentId);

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
  tx.status = "CAPTURED";
  tx.razorpayPaymentId = razorpayPaymentId;
  tx.razorpaySignature = razorpaySignature;
  tx.transactionId = razorpayPaymentId;
  tx.failureReason = null;
  tx.verifiedAt = new Date();
  await tx.save();

  const { subscription, user: updatedUser } = await activateUserSubscription({
    userId: tx.userId,
    plan: tx.plan,
    razorpayOrderId,
    razorpayPaymentId,
  });

  return {
    verified: true,
    transaction: tx,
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
  reason = "Payment failed or cancelled",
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
    if (tx.status === "CAPTURED" || tx.status === "SUCCESS") {
      return { handled: true, duplicate: true, event };
    }

    tx.status = "CAPTURED";
    if (paymentId) {
      tx.razorpayPaymentId = paymentId;
      tx.transactionId = paymentId;
    }
    tx.failureReason = null;
    tx.verifiedAt = new Date();
    await tx.save();

    await activateUserSubscription({
      userId: tx.userId,
      plan: tx.plan,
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
