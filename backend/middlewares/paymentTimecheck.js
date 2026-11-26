const paymentTimeCheck = (req, res, next) => {
  // Enforce 10AM-11AM IST window only when explicitly enabled via env
  if (process.env.ENFORCE_PAYMENT_TIME_WINDOW !== "true") {
    return next();
  }

  const now = new Date().toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour12: false,
  });

  if (now < "10:00:00" || now > "11:00:00") {
    return res.status(403).json({
      msg: "Payments allowed only between 10AM to 11AM IST",
    });
  }

  next();
};

export default paymentTimeCheck;
