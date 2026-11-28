export const MAX_TWEET_LENGTH = 500;

export const SUGGESTED_INTERESTS = [
  "Artificial Intelligence",
  "Machine Learning",
  "Programming",
  "Web Development",
  "Mobile App Development",
  "Electronics",
  "IoT",
  "Robotics",
  "Science and Technology",
  "Business and Startups",
  "Design and Creativity",
  "Gaming",
  "Education",
  "Photography",
  "Entertainment",
  "Sports",
  "Career Development",
  "Cybersecurity",
];

const RESERVED_USERNAMES = new Set([
  "admin",
  "api",
  "login",
  "signup",
  "onboarding",
  "profile",
  "subscription",
  "forgot-password",
  "about",
  "settings",
  "explore",
  "notifications",
]);

export function normalizeUsername(raw) {
  return String(raw || "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
}

export function validateUsername(raw) {
  const normalized = normalizeUsername(raw);
  if (!normalized) {
    return { valid: false, normalized, error: "Username is required" };
  }
  if (!/^[a-z0-9_]{3,20}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error:
        "Username must be 3–20 characters using lowercase letters, numbers, or underscores",
    };
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return {
      valid: false,
      normalized,
      error: "This username is reserved. Please choose another.",
    };
  }
  return { valid: true, normalized };
}

/**
 * Validates Indian (10-digit mobile starting 6-9 or +91...) and
 * international E.164 phone numbers (7–15 digits total).
 */
export function validateAndNormalizePhone(raw) {
  const input = String(raw || "").trim();
  if (!input) {
    return { valid: false, normalized: "", error: "Phone number is required" };
  }

  // Strip spaces, hyphens, parentheses, dots
  let cleaned = input.replace(/[\s\-().]/g, "");

  // Reject characters other than digits and optional leading '+'
  if (!/^\+?\d+$/.test(cleaned)) {
    return {
      valid: false,
      normalized: "",
      error:
        "Phone number must contain only digits and an optional leading country code (+)",
    };
  }

  // Normalize bare 10-digit Indian mobile numbers (e.g. 9876543210 -> +919876543210)
  if (!cleaned.startsWith("+")) {
    if (/^[6-9]\d{9}$/.test(cleaned)) {
      cleaned = `+91${cleaned}`;
    } else if (/^0[6-9]\d{9}$/.test(cleaned)) {
      cleaned = `+91${cleaned.slice(1)}`;
    } else if (/^\d{10,15}$/.test(cleaned)) {
      cleaned = `+${cleaned}`;
    } else {
      return {
        valid: false,
        normalized: "",
        error:
          "Enter a valid 10-digit Indian mobile number or international number with country code (e.g. +919876543210)",
      };
    }
  }

  // Indian +91 strict check: +91 followed by 10 digits starting with 6-9
  if (cleaned.startsWith("+91")) {
    const local = cleaned.slice(3);
    if (!/^[6-9]\d{9}$/.test(local)) {
      return {
        valid: false,
        normalized: "",
        error:
          "Indian phone numbers (+91) must have 10 digits starting with 6, 7, 8, or 9",
      };
    }
    return { valid: true, normalized: cleaned };
  }

  // General international E.164 check: + followed by country code (non-zero) and 7..15 digits total
  if (!/^\+[1-9]\d{6,14}$/.test(cleaned) || /^(\+\d)\1+$/.test(cleaned)) {
    return {
      valid: false,
      normalized: "",
      error:
        "Enter a valid international phone number with country code (7–15 digits, e.g. +14155552671)",
    };
  }

  return { valid: true, normalized: cleaned };
}

export function validateInterests(input, { minRequired = 2 } = {}) {
  if (!Array.isArray(input)) {
    return {
      valid: false,
      interests: [],
      error: `Please select at least ${minRequired} interests`,
    };
  }

  const allowedLowerMap = new Map(
    SUGGESTED_INTERESTS.map((item) => [item.toLowerCase(), item])
  );

  const unique = [];
  const seen = new Set();
  for (const item of input) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const canonical = allowedLowerMap.get(trimmed.toLowerCase()) || trimmed.slice(0, 48);
    const key = canonical.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(canonical);
    }
  }

  if (unique.length < minRequired) {
    return {
      valid: false,
      interests: unique,
      error: `Please select at least ${minRequired} interests`,
    };
  }

  return { valid: true, interests: unique.slice(0, 18) };
}
