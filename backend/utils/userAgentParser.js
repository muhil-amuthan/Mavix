/**
 * Reliable server-side User-Agent & Client-Hints parser.
 * Never trusts client-submitted browser/device claims in request bodies.
 */

function extractVersion(ua, regex) {
  const match = ua.match(regex);
  return match?.[1] ? match[1].replace(/_/g, ".") : "";
}

function parseBrowser(ua, secChUa = "") {
  const chLower = String(secChUa || "").toLowerCase();

  // Check Microsoft Edge BEFORE Chrome because Edge UA contains "Chrome/...".
  if (/Edg\/|EdgA\/|EdgiOS\/|Edge\//i.test(ua) || chLower.includes("microsoft edge")) {
    const version =
      extractVersion(ua, /EdgA?\/([\d.]+)/i) ||
      extractVersion(ua, /EdgiOS\/([\d.]+)/i) ||
      extractVersion(ua, /Edge\/([\d.]+)/i);
    return {
      browser: "Microsoft Edge",
      browserVersion: version || "Unknown",
      isChrome: false,
      isMicrosoftEdge: true,
    };
  }

  // Opera / Samsung / UC / Vivaldi / Brave must be distinguished from Chrome
  if (/OPR\/|Opera\//i.test(ua) || chLower.includes("opera")) {
    return {
      browser: "Opera",
      browserVersion: extractVersion(ua, /(?:OPR|Opera)\/([\d.]+)/i) || "Unknown",
      isChrome: false,
      isMicrosoftEdge: false,
    };
  }

  if (/SamsungBrowser\//i.test(ua)) {
    return {
      browser: "Samsung Internet",
      browserVersion: extractVersion(ua, /SamsungBrowser\/([\d.]+)/i) || "Unknown",
      isChrome: false,
      isMicrosoftEdge: false,
    };
  }

  if (/Brave/i.test(ua) || chLower.includes("brave")) {
    return {
      browser: "Brave",
      browserVersion: extractVersion(ua, /Chrome\/([\d.]+)/i) || "Unknown",
      isChrome: false,
      isMicrosoftEdge: false,
    };
  }

  if (/Vivaldi\//i.test(ua)) {
    return {
      browser: "Vivaldi",
      browserVersion: extractVersion(ua, /Vivaldi\/([\d.]+)/i) || "Unknown",
      isChrome: false,
      isMicrosoftEdge: false,
    };
  }

  if (/Firefox\/|FxiOS\//i.test(ua)) {
    return {
      browser: "Mozilla Firefox",
      browserVersion:
        extractVersion(ua, /(?:Firefox|FxiOS)\/([\d.]+)/i) || "Unknown",
      isChrome: false,
      isMicrosoftEdge: false,
    };
  }

  // Google Chrome (desktop, Android, iOS CriOS)
  if (/Chrome\/|CriOS\//i.test(ua) || chLower.includes("google chrome")) {
    return {
      browser: "Google Chrome",
      browserVersion:
        extractVersion(ua, /(?:Chrome|CriOS)\/([\d.]+)/i) || "Unknown",
      isChrome: true,
      isMicrosoftEdge: false,
    };
  }

  if (/Safari\//i.test(ua) && !/Chromium/i.test(ua)) {
    return {
      browser: "Apple Safari",
      browserVersion:
        extractVersion(ua, /Version\/([\d.]+)/i) ||
        extractVersion(ua, /Safari\/([\d.]+)/i) ||
        "Unknown",
      isChrome: false,
      isMicrosoftEdge: false,
    };
  }

  return {
    browser: "Other Browser",
    browserVersion: "Unknown",
    isChrome: false,
    isMicrosoftEdge: false,
  };
}

function parseOS(ua, secChPlatform = "") {
  const plat = String(secChPlatform || "").replace(/"/g, "").toLowerCase();

  if (/Windows NT 10\.0/i.test(ua) || plat === "windows") {
    return "Windows";
  }
  if (/Windows NT 6\.3/i.test(ua)) return "Windows 8.1";
  if (/Windows NT 6\.1/i.test(ua)) return "Windows 7";
  if (/Windows/i.test(ua)) return "Windows";

  if (/iPhone|iPad|iPod/i.test(ua) || plat === "ios") {
    const ver = extractVersion(ua, /OS ([\d_]+)/i);
    return ver ? `iOS ${ver}` : "iOS";
  }

  if (/Android/i.test(ua) || plat === "android") {
    const ver = extractVersion(ua, /Android ([\d.]+)/i);
    return ver ? `Android ${ver}` : "Android";
  }

  if (/CrOS/i.test(ua) || plat === "chrome os") {
    return "ChromeOS";
  }

  if (/Mac OS X|Macintosh/i.test(ua) || plat === "macos") {
    const ver = extractVersion(ua, /Mac OS X ([\d_]+)/i);
    return ver ? `macOS ${ver}` : "macOS";
  }

  if (/Linux/i.test(ua) || plat === "linux") {
    return "Linux";
  }

  return "Unknown OS";
}

function parseDeviceCategory(ua, secChMobile = "", hardwareFormFactor = "") {
  const mobileHint = String(secChMobile || "").trim() === "?1";
  const isMobileUa =
    mobileHint ||
    /Mobi|Mobile|Android|iPhone|iPad|iPod|Windows Phone|IEMobile|BlackBerry|Opera Mini|webOS|Silk|Kindle|Tablet/i.test(
      ua
    );

  // Mobile detection is strictly server-driven and can never be downgraded by client hints
  if (isMobileUa) {
    return "Mobile";
  }

  if (/CrOS|MacBook|Laptop/i.test(ua)) {
    return "Laptop";
  }

  // Only allow distinguishing Laptop vs Desktop when UA is already verified non-mobile
  if (hardwareFormFactor === "Laptop") {
    return "Laptop";
  }

  return "Desktop";
}

/**
 * Extracts normalized client IP address.
 */
export function extractClientIp(req) {
  const forwarded = req?.headers?.["x-forwarded-for"];
  let raw = "";
  if (typeof forwarded === "string" && forwarded.trim()) {
    raw = forwarded.split(",")[0].trim();
  } else {
    raw = req?.ip || req?.socket?.remoteAddress || "unknown";
  }

  if (typeof raw === "string" && raw.startsWith("::ffff:")) {
    return raw.slice(7);
  }
  return String(raw || "unknown");
}

/**
 * Parses request headers into canonical browser, OS, and device category metadata.
 */
export function parseClientEnvironment(req, { hardwareFormFactor = "" } = {}) {
  const ua = String(req?.headers?.["user-agent"] || "");
  const secChUa = String(req?.headers?.["sec-ch-ua"] || "");
  const secChMobile = String(req?.headers?.["sec-ch-ua-mobile"] || "");
  const secChPlatform = String(req?.headers?.["sec-ch-ua-platform"] || "");

  const browserInfo = parseBrowser(ua, secChUa);
  const os = parseOS(ua, secChPlatform);
  const deviceCategory = parseDeviceCategory(ua, secChMobile, hardwareFormFactor);

  return {
    userAgent: ua.slice(0, 512),
    browser: browserInfo.browser,
    browserVersion: browserInfo.browserVersion,
    browserDisplay:
      browserInfo.browserVersion && browserInfo.browserVersion !== "Unknown"
        ? `${browserInfo.browser} ${browserInfo.browserVersion}`
        : browserInfo.browser,
    os,
    deviceCategory,
    isChrome: browserInfo.isChrome,
    isMicrosoftEdge: browserInfo.isMicrosoftEdge,
    isMobile: deviceCategory === "Mobile",
    ipAddress: extractClientIp(req),
  };
}
