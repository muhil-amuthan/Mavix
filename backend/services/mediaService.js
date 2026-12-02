import { getCloudinary } from "../config/cloudinary.js";

export const MEDIA_RULES = {
  avatar: {
    folderPrefix: "mavix/avatars",
    resourceType: "image",
    maxBytes: 5 * 1024 * 1024, // 5 MB
    allowedMimeTypes: [
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp",
      "image/gif",
    ],
    transformation: [
      { width: 400, height: 400, crop: "fill", gravity: "face" },
      { quality: "auto", fetch_format: "auto" },
    ],
  },
  image: {
    folderPrefix: "mavix/tweets",
    resourceType: "image",
    maxBytes: 10 * 1024 * 1024, // 10 MB
    allowedMimeTypes: [
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp",
      "image/gif",
    ],
    transformation: [{ quality: "auto", fetch_format: "auto" }],
  },
  audio: {
    folderPrefix: "mavix/audio",
    resourceType: "video", // Cloudinary uses "video" resource_type for audio files
    maxBytes: 100 * 1024 * 1024, // 100 MB
    allowedMimeTypes: [
      "audio/mpeg",
      "audio/mp3",
      "audio/wav",
      "audio/wave",
      "audio/x-wav",
      "audio/ogg",
      "audio/webm",
      "audio/mp4",
      "audio/aac",
      "audio/x-m4a",
      "video/webm", // some browsers label recorded audio blobs video/webm
    ],
    transformation: [],
  },
};

export function validateMediaFile(file, category) {
  const rules = MEDIA_RULES[category];
  if (!rules) {
    const err = new Error("Unsupported upload category");
    err.statusCode = 400;
    throw err;
  }

  if (!file || !file.buffer || file.size === 0) {
    const err = new Error("No media file provided");
    err.statusCode = 400;
    throw err;
  }

  const mime = String(file.mimetype || "").toLowerCase();
  if (!rules.allowedMimeTypes.includes(mime)) {
    const err = new Error(
      `Unsupported file type (${mime}). Allowed: ${rules.allowedMimeTypes.join(", ")}`
    );
    err.statusCode = 400;
    throw err;
  }

  if (file.size > rules.maxBytes) {
    const maxMb = Math.round(rules.maxBytes / (1024 * 1024));
    const err = new Error(`File exceeds maximum allowed size of ${maxMb} MB`);
    err.statusCode = 400;
    throw err;
  }

  return rules;
}

/**
 * Uploads an in-memory buffer to Cloudinary inside a user-scoped folder.
 */
export async function uploadMediaBuffer(file, { userId, category }) {
  const rules = validateMediaFile(file, category);
  const cloudinary = getCloudinary();
  const folder = `${rules.folderPrefix}/${String(userId)}`;

  return new Promise((resolve, reject) => {
    const options = {
      folder,
      resource_type: rules.resourceType,
      use_filename: false,
      unique_filename: true,
      overwrite: false,
    };

    if (rules.transformation.length > 0) {
      options.transformation = rules.transformation;
    }

    const stream = cloudinary.uploader.upload_stream(options, (error, result) => {
      if (error || !result) {
        return reject(
          new Error(error?.message || "Cloudinary upload failed")
        );
      }

      resolve({
        url: result.secure_url,
        publicId: result.public_id,
        resourceType: result.resource_type,
        bytes: result.bytes,
        format: result.format,
      });
    });

    stream.end(file.buffer);
  });
}

/**
 * Checks whether a Cloudinary public_id belongs strictly to the given user's
 * Mavix upload namespace so users can never reference or delete others' assets.
 */
export function isOwnedPublicId(publicId, userId) {
  if (!publicId || !userId) return false;
  const uid = String(userId);
  const pid = String(publicId);
  return (
    pid.startsWith(`mavix/avatars/${uid}/`) ||
    pid.startsWith(`mavix/tweets/${uid}/`) ||
    pid.startsWith(`mavix/audio/${uid}/`)
  );
}

/**
 * Deletes a Cloudinary asset by publicId. Never throws if asset is already missing.
 */
export async function deleteMediaAsset(publicId, resourceType = "image") {
  if (!publicId) return null;
  try {
    const cloudinary = getCloudinary();
    return await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType,
    });
  } catch (err) {
    console.error("Cloudinary asset deletion warning:", err.message);
    return null;
  }
}
