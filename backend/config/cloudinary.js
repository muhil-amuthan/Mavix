import crypto from "crypto";
import { v2 as cloudinary } from "cloudinary";

let configuredFingerprint = null;

function readCloudinaryEnv() {
  return {
    cloudName: String(process.env.CLOUDINARY_CLOUD_NAME || "").trim(),
    apiKey: String(process.env.CLOUDINARY_API_KEY || "").trim(),
    apiSecret: String(process.env.CLOUDINARY_API_SECRET || "").trim(),
  };
}

export function isCloudinaryConfigured() {
  const { cloudName, apiKey, apiSecret } = readCloudinaryEnv();

  return Boolean(
    cloudName &&
      apiKey &&
      apiSecret &&
      !cloudName.startsWith("your_") &&
      !apiKey.startsWith("your_") &&
      !apiSecret.startsWith("your_")
  );
}

/**
 * Returns the configured Cloudinary v2 client, throwing a descriptive
 * error (without exposing secret values) if credentials are missing.
 */
export function getCloudinary() {
  if (!isCloudinaryConfigured()) {
    throw new Error(
      "Cloudinary credentials are not configured in backend/.env"
    );
  }

  const { cloudName, apiKey, apiSecret } = readCloudinaryEnv();
  const secretHash = crypto.createHash("sha256").update(apiSecret).digest("hex");
  const fingerprint = `${cloudName}:${apiKey}:${secretHash}`;

  if (configuredFingerprint !== fingerprint) {
    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });
    configuredFingerprint = fingerprint;
  }

  return cloudinary;
}
