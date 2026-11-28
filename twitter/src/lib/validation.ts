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
] as const;

export function normalizeUsername(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
}

export function validateUsernameFormat(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeUsername(raw);
  if (!normalized) {
    return { valid: false, normalized, error: "Username is required" };
  }
  if (!/^[a-z0-9_]{3,20}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: "Use 3–20 lowercase letters, numbers, or underscores",
    };
  }
  return { valid: true, normalized };
}

export function validatePhoneInput(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const input = String(raw || "").trim();
  if (!input) {
    return { valid: false, normalized: "", error: "Phone number is required" };
  }

  let cleaned = input.replace(/[\s\-().]/g, "");
  if (!/^\+?\d+$/.test(cleaned)) {
    return {
      valid: false,
      normalized: "",
      error: "Use digits with optional leading + country code",
    };
  }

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
        error: "Enter a valid 10-digit Indian mobile or international (+code) number",
      };
    }
  }

  if (cleaned.startsWith("+91")) {
    const local = cleaned.slice(3);
    if (!/^[6-9]\d{9}$/.test(local)) {
      return {
        valid: false,
        normalized: "",
        error: "Indian numbers (+91) must have 10 digits starting with 6–9",
      };
    }
    return { valid: true, normalized: cleaned };
  }

  if (!/^\+[1-9]\d{6,14}$/.test(cleaned) || /^(\+\d)\1+$/.test(cleaned)) {
    return {
      valid: false,
      normalized: "",
      error: "Enter a valid international E.164 phone number (e.g. +14155552671)",
    };
  }

  return { valid: true, normalized: cleaned };
}
