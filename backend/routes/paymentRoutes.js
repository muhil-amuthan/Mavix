import express from "express";
import paymentTimeCheck from "../middlewares/paymentTimecheck.js";
import requireAuthUser, { requireActiveUser } from "../middlewares/requireAuthUser.js";
import { createRateLimiter } from "../middlewares/rateLimiter.js";
import {
  getPaymentWindowStatusController,
  getPlansController,
  createOrderController,
  verifyPaymentController,
  paymentFailedController,
  paymentCancelledController,
  getMyTransactionsController,
  downloadInvoiceController,
} from "../controllers/paymentController.js";

const router = express.Router();

const paymentLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  keyGenerator: (req) => `pay:${req.currentUser?._id || req.ip}`,
  message: "Too many payment attempts. Please try again shortly.",
});

router.get("/window-status", getPaymentWindowStatusController);
router.get("/plans", getPlansController);

router.post(
  "/create-order",
  requireAuthUser,
  requireActiveUser,
  paymentLimiter,
  paymentTimeCheck,
  createOrderController
);

router.post(
  "/verify-payment",
  requireAuthUser,
  requireActiveUser,
  paymentLimiter,
  paymentTimeCheck,
  verifyPaymentController
);

router.post(
  "/payment-failed",
  requireAuthUser,
  paymentFailedController
);

router.post(
  "/payment-cancelled",
  requireAuthUser,
  paymentCancelledController
);

router.get(
  "/transactions",
  requireAuthUser,
  getMyTransactionsController
);

router.get(
  "/invoices/:transactionId/download",
  requireAuthUser,
  downloadInvoiceController
);

export default router;
