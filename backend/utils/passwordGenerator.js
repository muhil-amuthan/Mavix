import crypto from "crypto";

const UPPERCASE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LOWERCASE = "abcdefghijklmnopqrstuvwxyz";
const LETTERS_ONLY = UPPERCASE + LOWERCASE;

/**
 * Generates a cryptographically secure random password containing ONLY
 * uppercase and lowercase English letters (no digits, no special characters).
 */
export function generatePassword(length = 12) {
  const targetLength = Math.max(8, Math.min(64, Math.trunc(Number(length) || 12)));
  const chars = [];

  // Ensure at least one uppercase and one lowercase letter
  chars.push(UPPERCASE[crypto.randomInt(0, UPPERCASE.length)]);
  chars.push(LOWERCASE[crypto.randomInt(0, LOWERCASE.length)]);

  for (let i = 2; i < targetLength; i++) {
    chars.push(LETTERS_ONLY[crypto.randomInt(0, LETTERS_ONLY.length)]);
  }

  // Cryptographically secure Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join("");
}
