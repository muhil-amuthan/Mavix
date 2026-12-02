import fs from "fs/promises";
import { getCloudinary } from "../config/cloudinary.js";
import {
  inspectAudioBuffer,
  inspectAudioFile,
  MAX_AUDIO_DURATION_SECONDS,
  MAX_AUDIO_SIZE_BYTES,
} from "../utils/audioInspector.js";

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
    maxBytes: MAX_AUDIO_SIZE_BYTES, // 100 MB
    maxDurationSeconds: MAX_AUDIO_DURATION_SECONDS, // 5 minutes (300s)
    allowedMimeTypes: [
      "audio/mpeg",
      "audio/mp3",
      "audio/wav",
      "audio/wave",
      "audio/x-wav",
      "audio/ogg",
      "audio/opus",
      "audio/webm",
      "audio/mp4",
      "audio/m4a",
      "audio/aac",
      "audio/x-m4a",
      "audio/flac",
      "audio/x-flac",
      "video/webm", // Browsers often label recorded audio blobs video/webm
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

  const hasData = Boolean(file && (file.buffer || file.path) && file.size > 0);
  if (!hasData) {
    const err = new Error("No media file provided");
    err.statusCode = 400;
    throw err;
  }

  // Normalize MIME (strip codec suffixes such as "audio/webm;codecs=opus")
  const rawMime = String(file.mimetype || "").toLowerCase();
  const baseMime = rawMime.split(";")[0].trim();

  if (!rules.allowedMimeTypes.includes(baseMime)) {
    const err = new Error(
      `Unsupported file type (${baseMime}). Allowed: ${rules.allowedMimeTypes.join(", ")}`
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

async function uploadToCloudinaryFromFile(cloudinary, filePath, fileSize, options) {
  // Use chunked upload_large for files > 20 MB (up to 100 MB audio)
  if (fileSize > 20 * 1024 * 1024) {
    return await new Promise((resolve, reject) => {
      cloudinary.uploader.upload_large(
        filePath,
        { ...options, chunk_size: 6 * 1024 * 1024 },
        (error, result) => {
          if (error || !result) {
            return reject(new Error(error?.message || "Cloudinary upload failed"));
          }
          resolve(result);
        }
      );
    });
  }

  return await cloudinary.uploader.upload(filePath, options);
}

/**
 * Validates and uploads an audio or image file (from memory buffer or temp disk file)
 * to Cloudinary inside a user-scoped folder.
 * For audio: performs magic-byte format verification AND actual duration validation (<= 300s)
 * both locally and against Cloudinary metadata.
 */
export async function uploadMediaFile(file, { userId, category }) {
  const rules = validateMediaFile(file, category);
  let inspectedAudio = null;

  if (category === "audio") {
    inspectedAudio = file.path
      ? await inspectAudioFile(file.path, file.size)
      : inspectAudioBuffer(file.buffer, file.size);
  }

  const cloudinary = getCloudinary();
  const folder = `${rules.folderPrefix}/${String(userId)}`;
  const options = {
    folder,
    resource_type: rules.resourceType,
    use_filename: false,
    unique_filename: true,
    overwrite: false,
    ...(rules.transformation.length > 0
      ? { transformation: rules.transformation }
      : {}),
  };

  let result;
  if (file.path) {
    result = await uploadToCloudinaryFromFile(
      cloudinary,
      file.path,
      file.size,
      options
    );
  } else {
    result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(options, (error, res) => {
        if (error || !res) {
          return reject(
            new Error(error?.message || "Cloudinary upload failed")
          );
        }
        resolve(res);
      });
      stream.end(file.buffer);
    });
  }

  // Double-check actual audio duration reported by Cloudinary
  let verifiedDuration = inspectedAudio?.durationSeconds ?? null;
  if (category === "audio") {
    const cloudDuration =
      typeof result.duration === "number" && Number.isFinite(result.duration)
        ? result.duration
        : null;

    if (cloudDuration !== null) {
      verifiedDuration =
        verifiedDuration !== null
          ? Math.max(verifiedDuration, cloudDuration)
          : cloudDuration;
    }

    if (
      verifiedDuration !== null &&
      verifiedDuration > MAX_AUDIO_DURATION_SECONDS
    ) {
      await deleteMediaAsset(result.public_id, "video");
      const err = new Error(
        `Audio duration (${Math.round(
          verifiedDuration
        )}s) exceeds maximum allowed limit of 5 minutes (300 seconds).`
      );
      err.statusCode = 400;
      throw err;
    }
  }

  return {
    url: result.secure_url,
    publicId: result.public_id,
    resourceType: result.resource_type,
    bytes: result.bytes || file.size,
    format: result.format || inspectedAudio?.format || null,
    durationSeconds:
      verifiedDuration !== null ? Math.round(verifiedDuration * 100) / 100 : null,
  };
}

// Preserve legacy export alias
export async function uploadMediaBuffer(file, opts) {
  return await uploadMediaFile(file, opts);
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

export async function removeTempUploadFile(file) {
  if (file?.path) {
    await fs.unlink(file.path).catch(() => {});
  }
}
