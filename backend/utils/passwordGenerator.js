import crypto from "crypto";

export function generatePassword(length = 10) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  const safeLength = Math.max(8, Math.min(64, Number.isInteger(length) ? length : 10));
  let password = "";
  const max = Math.floor(256 / chars.length) * chars.length;

  while (password.length < safeLength) {
    const bytes = crypto.randomBytes(safeLength - password.length + 8);
    for (const byte of bytes) {
      if (byte >= max) continue;
      password += chars[byte % chars.length];
      if (password.length === safeLength) break;
    }
  }
  return password;
}
