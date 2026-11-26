import express from "express";
import paymentTimeCheck from "../middlewares/paymentTimecheck.js";
import requireAuthUser from "../middlewares/requireAuthUser.js";
import {
  getPlansController,
  createOrderController,
  verifyPaymentController,
  paymentFailedController,
  getMyTransactionsController,
} from "../controllers/paymentController.js";

const router = express.Router();

router.get("/plans", getPlansController);

router.post(
  "/create-order",
  requireAuthUser,
  paymentTimeCheck,
  createOrderController
);

router.post(
  "/verify-payment",
  requireAuthUser,
  verifyPaymentController
);

router.post(
  "/payment-failed",
  requireAuthUser,
  paymentFailedController
);

router.get(
  "/transactions",
  requireAuthUser,
  getMyTransactionsController
);

export default router;
