const IST_TIMEZONE = "Asia/Kolkata";

const istPartsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const istDateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: IST_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Extracts reliable numeric date/time components in Asia/Kolkata (IST)
 * regardless of the host server's OS timezone.
 */
export function getIstTimeParts(dateInput = new Date()) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const parts = istPartsFormatter.formatToParts(date);
  const map = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = Number(part.value);
    }
  }

  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour,
    minute: map.minute,
    second: map.second,
    totalSeconds: map.hour * 3600 + map.minute * 60 + map.second,
  };
}

/**
 * Returns the calendar date in IST formatted as YYYY-MM-DD.
 */
export function getIstDateKey(dateInput = new Date()) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return istDateKeyFormatter.format(date);
}

/**
 * Formats a human-readable IST date and time string (e.g. "02 Dec 2026, 10:30:15 AM IST").
 */
export function formatIstDateTime(dateInput = new Date()) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return (
    date.toLocaleString("en-IN", {
      timeZone: IST_TIMEZONE,
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }) + " IST"
  );
}

/**
 * Payments allowed strictly between 10:00 AM and 11:00 AM IST ([10:00:00, 11:00:00)).
 */
export function isWithinPaymentWindow(dateInput = new Date()) {
  const { hour } = getIstTimeParts(dateInput);
  return hour >= 10 && hour < 11;
}

/**
 * Mobile logins allowed strictly between 10:00 AM and 1:00 PM IST ([10:00:00, 13:00:00)).
 */
export function isWithinMobileLoginWindow(dateInput = new Date()) {
  const { hour } = getIstTimeParts(dateInput);
  return hour >= 10 && hour < 13;
}

/**
 * Audio tweet uploads allowed strictly between 2:00 PM and 7:00 PM IST ([14:00:00, 19:00:00)).
 */
export function isWithinAudioUploadWindow(dateInput = new Date()) {
  const { hour } = getIstTimeParts(dateInput);
  return hour >= 14 && hour < 19;
}

export function getWindowMetadata(windowType, dateInput = new Date()) {
  const parts = getIstTimeParts(dateInput);
  const currentIstTime = `${String(parts.hour).padStart(2, "0")}:${String(
    parts.minute
  ).padStart(2, "0")}:${String(parts.second).padStart(2, "0")} IST`;

  if (windowType === "payment") {
    return {
      allowed: isWithinPaymentWindow(dateInput),
      windowLabel: "10:00 AM – 11:00 AM IST",
      timezone: IST_TIMEZONE,
      currentIstTime,
      serverTimestamp: new Date(dateInput).toISOString(),
    };
  }
  if (windowType === "mobile-login") {
    return {
      allowed: isWithinMobileLoginWindow(dateInput),
      windowLabel: "10:00 AM – 1:00 PM IST",
      timezone: IST_TIMEZONE,
      currentIstTime,
      serverTimestamp: new Date(dateInput).toISOString(),
    };
  }
  if (windowType === "audio") {
    return {
      allowed: isWithinAudioUploadWindow(dateInput),
      windowLabel: "2:00 PM – 7:00 PM IST",
      timezone: IST_TIMEZONE,
      currentIstTime,
      serverTimestamp: new Date(dateInput).toISOString(),
    };
  }
  throw new Error(`Unknown window type: ${windowType}`);
}
