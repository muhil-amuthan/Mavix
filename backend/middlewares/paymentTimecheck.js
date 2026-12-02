import { getWindowMetadata, isWithinPaymentWindow } from "../utils/istTime.js";

/**
 * Enforces that Razorpay payment initiation & verification occur ONLY
 * between 10:00 AM and 11:00 AM IST (Asia/Kolkata), using the server's clock.
 */
const paymentTimeCheck = (req, res, next) => {
  const now = new Date();
  if (!isWithinPaymentWindow(now)) {
    const meta = getWindowMetadata("payment", now);
    return res.status(403).json({
      error: "Payments are allowed only between 10:00 AM and 11:00 AM IST.",
      msg: "Payments are allowed only between 10:00 AM and 11:00 AM IST.",
      code: "PAYMENT_WINDOW_CLOSED",
      ...meta,
    });
  }

  next();
};

export default paymentTimeCheck;
