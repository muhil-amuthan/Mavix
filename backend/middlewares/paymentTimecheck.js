// Subscription order creation is available only from 10:00 through 10:59 IST.
const paymentTimeCheck = (_req, res, next) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);
  const minutesSinceMidnight = hour * 60 + minute;

  if (minutesSinceMidnight < 600 || minutesSinceMidnight >= 660) {
    return res.status(403).json({
      msg: "Payments are allowed only between 10:00 AM and 11:00 AM IST.",
    });
  }
  return next();
};

export default paymentTimeCheck;
