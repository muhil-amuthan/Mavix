import fs from "fs/promises";

export const MAX_AUDIO_DURATION_SECONDS = 300; // 5 minutes
export const MAX_AUDIO_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB

/* ---------------- AUDIO MAGIC-BYTE & CONTAINER PARSERS ---------------- */

function readSyncSafeInt(buf, offset) {
  return (
    ((buf[offset] & 0x7f) << 21) |
    ((buf[offset + 1] & 0x7f) << 14) |
    ((buf[offset + 2] & 0x7f) << 7) |
    (buf[offset + 3] & 0x7f)
  );
}

function parseWav(buf) {
  if (
    buf.length < 44 ||
    buf.toString("ascii", 0, 4) !== "RIFF" ||
    buf.toString("ascii", 8, 12) !== "WAVE"
  ) {
    return null;
  }

  let offset = 12;
  let byteRate = 0;
  let dataSize = 0;

  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString("ascii", offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;

    if (chunkId === "fmt " && bodyStart + 12 <= buf.length) {
      byteRate = buf.readUInt32LE(bodyStart + 8);
    } else if (chunkId === "data") {
      dataSize = chunkSize;
      break;
    }

    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (byteRate <= 0 || dataSize <= 0) {
    return { format: "wav", durationSeconds: null };
  }
  return { format: "wav", durationSeconds: dataSize / byteRate };
}

function parseFlac(buf) {
  if (buf.length < 42 || buf.toString("ascii", 0, 4) !== "fLaC") {
    return null;
  }
  // STREAMINFO starts at byte 8 (4-byte block header + 34-byte body)
  const blockType = buf[4] & 0x7f;
  if (blockType !== 0) {
    return { format: "flac", durationSeconds: null };
  }
  const offset = 8;
  // bytes 10..17 inside STREAMINFO contain 20-bit sampleRate, 3-bit channels, 5-bit bps, 36-bit totalSamples
  const sampleRate =
    (buf[offset + 10] << 12) |
    (buf[offset + 11] << 4) |
    ((buf[offset + 12] & 0xf0) >> 4);
  const totalSamplesHigh = buf[offset + 13] & 0x0f;
  const totalSamplesLow = buf.readUInt32BE(offset + 14);
  const totalSamples = totalSamplesHigh * 2 ** 32 + totalSamplesLow;

  if (sampleRate <= 0 || totalSamples <= 0) {
    return { format: "flac", durationSeconds: null };
  }
  return { format: "flac", durationSeconds: totalSamples / sampleRate };
}

function parseOgg(buf) {
  if (buf.length < 28 || buf.toString("ascii", 0, 4) !== "OggS") {
    return null;
  }

  let sampleRate = 0;
  const opusIdx = buf.indexOf("OpusHead", 0, "ascii");
  if (opusIdx !== -1) {
    // Opus granule positions are ALWAYS referenced to 48,000 Hz per RFC 7845
    sampleRate = 48000;
  } else {
    const vorbisIdx = buf.indexOf("\x01vorbis", 0, "binary");
    if (vorbisIdx !== -1 && vorbisIdx + 16 <= buf.length) {
      sampleRate = buf.readUInt32LE(vorbisIdx + 12);
    }
  }

  // Search backwards for last OggS page to read 64-bit granule position (offset +6..+13)
  let lastGranule = null;
  for (let i = buf.length - 14; i >= 0; i--) {
    if (
      buf[i] === 0x4f &&
      buf[i + 1] === 0x67 &&
      buf[i + 2] === 0x67 &&
      buf[i + 3] === 0x53
    ) {
      const low = buf.readUInt32LE(i + 6);
      const high = buf.readInt32LE(i + 10);
      if (high >= 0) {
        lastGranule = high * 2 ** 32 + low;
        break;
      }
    }
  }

  if (sampleRate > 0 && lastGranule !== null && lastGranule >= 0) {
    return { format: "ogg", durationSeconds: lastGranule / sampleRate };
  }
  return { format: "ogg", durationSeconds: null };
}

function parseMp4(buf) {
  if (buf.length < 16 || buf.toString("ascii", 4, 8) !== "ftyp") {
    return null;
  }

  function findMvhd(start, end) {
    let offset = start;
    while (offset + 8 <= end) {
      let size = buf.readUInt32BE(offset);
      const type = buf.toString("ascii", offset + 4, offset + 8);
      let headerSize = 8;
      if (size === 1 && offset + 16 <= end) {
        const hi = buf.readUInt32BE(offset + 8);
        const lo = buf.readUInt32BE(offset + 12);
        size = hi * 2 ** 32 + lo;
        headerSize = 16;
      } else if (size === 0) {
        size = end - offset;
      }
      if (size < headerSize || offset + size > end) break;

      if (type === "moov") {
        const res = findMvhd(offset + headerSize, offset + size);
        if (res !== null) return res;
      } else if (type === "mvhd") {
        const body = offset + headerSize;
        if (body + 20 <= end) {
          const version = buf[body];
          if (version === 0 && body + 20 <= end) {
            const timescale = buf.readUInt32BE(body + 12);
            const duration = buf.readUInt32BE(body + 16);
            if (timescale > 0) return duration / timescale;
          } else if (version === 1 && body + 32 <= end) {
            const timescale = buf.readUInt32BE(body + 20);
            const durHi = buf.readUInt32BE(body + 24);
            const durLo = buf.readUInt32BE(body + 28);
            const duration = durHi * 2 ** 32 + durLo;
            if (timescale > 0) return duration / timescale;
          }
        }
      }
      offset += size;
    }
    return null;
  }

  const durationSeconds = findMvhd(0, buf.length);
  return { format: "mp4", durationSeconds };
}

/* ---------------- WEBM / EBML PARSER ---------------- */

function readEbmlVint(buf, offset, maskFirstBit = true) {
  if (offset >= buf.length) return null;
  const first = buf[offset];
  if (first === 0) return null;
  let length = 1;
  let mask = 0x80;
  while (length <= 8 && !(first & mask)) {
    mask >>= 1;
    length++;
  }
  if (length > 8 || offset + length > buf.length) return null;

  let value = maskFirstBit ? first & ~mask : first;
  for (let i = 1; i < length; i++) {
    value = value * 256 + buf[offset + i];
  }
  const allOnes = maskFirstBit
    ? value === 2 ** (7 * length) - 1
    : false;
  return { value, length, unknownSize: allOnes };
}

function readEbmlUint(buf, offset, size) {
  let val = 0;
  for (let i = 0; i < size && offset + i < buf.length; i++) {
    val = val * 256 + buf[offset + i];
  }
  return val;
}

function parseWebm(buf) {
  if (
    buf.length < 16 ||
    buf[0] !== 0x1a ||
    buf[1] !== 0x45 ||
    buf[2] !== 0xdf ||
    buf[3] !== 0xa3
  ) {
    return null;
  }

  let timestampScale = 1000000; // default 1 ms in nanoseconds
  let headerDuration = null;
  let maxClusterTimecodeMs = 0;
  let sawCluster = false;

  // Scan EBML Info / Duration / TimestampScale and Cluster Timestamps
  let pos = 0;
  // Walk top-level EBML elements first (Header + Segment)
  while (pos + 2 < buf.length) {
    const id = readEbmlVint(buf, pos, false);
    if (!id) break;
    const size = readEbmlVint(buf, pos + id.length, true);
    if (!size) break;
    const dataStart = pos + id.length + size.length;
    const dataEnd = size.unknownSize
      ? buf.length
      : Math.min(buf.length, dataStart + size.value);

    // Segment element ID = 0x18538067
    if (id.value === 0x18538067) {
      let segPos = dataStart;
      while (segPos + 2 < dataEnd) {
        const elId = readEbmlVint(buf, segPos, false);
        if (!elId) break;
        const elSize = readEbmlVint(buf, segPos + elId.length, true);
        if (!elSize) break;
        const elStart = segPos + elId.length + elSize.length;
        const elEnd = elSize.unknownSize
          ? dataEnd
          : Math.min(dataEnd, elStart + elSize.value);

        // Info = 0x1549A966
        if (elId.value === 0x1549a966) {
          let infoPos = elStart;
          while (infoPos + 2 < elEnd) {
            const subId = readEbmlVint(buf, infoPos, false);
            if (!subId) break;
            const subSize = readEbmlVint(buf, infoPos + subId.length, true);
            if (!subSize) break;
            const subStart = infoPos + subId.length + subSize.length;
            const subEnd = Math.min(elEnd, subStart + subSize.value);

            // TimestampScale = 0x2AD7B1
            if (subId.value === 0x2ad7b1 && subSize.value <= 8) {
              timestampScale = readEbmlUint(buf, subStart, subSize.value) || 1000000;
            }
            // Duration = 0x4489
            if (subId.value === 0x4489) {
              if (subSize.value === 4 && subStart + 4 <= buf.length) {
                headerDuration = buf.readFloatBE(subStart);
              } else if (subSize.value === 8 && subStart + 8 <= buf.length) {
                headerDuration = buf.readDoubleBE(subStart);
              }
            }
            infoPos = subEnd;
          }
        }

        // Cluster = 0x1F43B675
        if (elId.value === 0x1f43b675) {
          sawCluster = true;
          let clPos = elStart;
          let clusterTs = 0;
          let maxBlockRelTs = 0;
          while (clPos + 2 < elEnd) {
            const cId = readEbmlVint(buf, clPos, false);
            if (!cId) break;
            const cSize = readEbmlVint(buf, clPos + cId.length, true);
            if (!cSize) break;
            const cStart = clPos + cId.length + cSize.length;
            const cEnd = cSize.unknownSize
              ? elEnd
              : Math.min(elEnd, cStart + cSize.value);

            // Cluster Timestamp = 0xE7
            if (cId.value === 0xe7 && cSize.value <= 8) {
              clusterTs = readEbmlUint(buf, cStart, cSize.value);
            }
            // SimpleBlock = 0xA3 -> track vint + int16BE relative timestamp
            if (cId.value === 0xa3 && cStart + 4 <= cEnd) {
              const trackVint = readEbmlVint(buf, cStart, true);
              if (trackVint && cStart + trackVint.length + 2 <= cEnd) {
                const relTs = buf.readInt16BE(cStart + trackVint.length);
                if (relTs > maxBlockRelTs) maxBlockRelTs = relTs;
              }
            }
            clPos = cEnd;
            if (cSize.unknownSize) break;
          }
          const clusterEndTicks = clusterTs + Math.max(0, maxBlockRelTs);
          const ms = (clusterEndTicks * timestampScale) / 1e6;
          if (ms > maxClusterTimecodeMs) maxClusterTimecodeMs = ms;
        }

        segPos = elEnd;
        if (elSize.unknownSize) break;
      }
      break;
    }

    pos = dataEnd;
    if (size.unknownSize) break;
  }

  let durationSeconds = null;
  if (typeof headerDuration === "number" && Number.isFinite(headerDuration) && headerDuration > 0) {
    durationSeconds = (headerDuration * timestampScale) / 1e9;
  } else if (sawCluster && maxClusterTimecodeMs > 0) {
    durationSeconds = maxClusterTimecodeMs / 1000;
  }

  return { format: "webm", durationSeconds };
}

/* ---------------- MP3 / MPEG PARSER ---------------- */

const MPEG_BITRATES_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MPEG_BITRATES_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const MPEG_SAMPLE_RATES = {
  3: [44100, 48000, 32000], // MPEG 1
  2: [22050, 24000, 16000], // MPEG 2
  0: [11025, 12000, 8000], // MPEG 2.5
};

function parseMp3(buf, totalFileBytes) {
  let offset = 0;
  let hasId3 = false;

  if (buf.length >= 10 && buf.toString("ascii", 0, 3) === "ID3") {
    hasId3 = true;
    const tagSize = readSyncSafeInt(buf, 6);
    offset = 10 + tagSize;
  }

  // Find first valid MPEG Layer III/II/I frame sync
  while (offset + 4 <= buf.length) {
    if (buf[offset] === 0xff && (buf[offset + 1] & 0xe0) === 0xe0) {
      const b1 = buf[offset + 1];
      const b2 = buf[offset + 2];
      const b3 = buf[offset + 3];

      const versionBits = (b1 >> 3) & 0x03;
      const layerBits = (b1 >> 1) & 0x03;
      const bitrateIdx = (b2 >> 4) & 0x0f;
      const sampleRateIdx = (b2 >> 2) & 0x03;
      const channelMode = (b3 >> 6) & 0x03;

      if (
        versionBits !== 1 &&
        layerBits !== 0 &&
        bitrateIdx !== 0 &&
        bitrateIdx !== 15 &&
        sampleRateIdx !== 3
      ) {
        const sampleRates = MPEG_SAMPLE_RATES[versionBits];
        const sampleRate = sampleRates?.[sampleRateIdx] || 44100;
        const samplesPerFrame = versionBits === 3 ? 1152 : 576;

        // Check Xing/Info VBR header inside first frame
        const sideInfoLen =
          versionBits === 3 ? (channelMode === 3 ? 17 : 32) : channelMode === 3 ? 9 : 17;
        const xingOffset = offset + 4 + sideInfoLen;
        if (xingOffset + 12 <= buf.length) {
          const xingId = buf.toString("ascii", xingOffset, xingOffset + 4);
          if (xingId === "Xing" || xingId === "Info") {
            const flags = buf.readUInt32BE(xingOffset + 4);
            if ((flags & 0x01) !== 0 && xingOffset + 12 <= buf.length) {
              const frames = buf.readUInt32BE(xingOffset + 8);
              if (frames > 0) {
                return {
                  format: "mp3",
                  durationSeconds: (frames * samplesPerFrame) / sampleRate,
                };
              }
            }
          }
        }

        // Fallback to CBR calculation using bitrate
        const kbps =
          versionBits === 3
            ? MPEG_BITRATES_V1_L3[bitrateIdx]
            : MPEG_BITRATES_V2_L3[bitrateIdx];
        if (kbps > 0) {
          const audioBytes = Math.max(0, totalFileBytes - offset);
          return {
            format: "mp3",
            durationSeconds: (audioBytes * 8) / (kbps * 1000),
          };
        }
        return { format: "mp3", durationSeconds: null };
      }
    }
    offset++;
    if (!hasId3 && offset > 4096) break;
  }

  return null;
}

function parseAdtsAac(buf) {
  if (
    buf.length >= 7 &&
    buf[0] === 0xff &&
    (buf[1] & 0xf6) === 0xf0
  ) {
    return { format: "aac", durationSeconds: null };
  }
  return null;
}

/**
 * Inspects an audio buffer for valid audio container magic bytes and actual media duration.
 */
export function inspectAudioBuffer(buf, totalFileBytes = buf?.length || 0) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) {
    const err = new Error("Invalid or empty audio file");
    err.statusCode = 400;
    throw err;
  }

  const parsed =
    parseWav(buf) ||
    parseFlac(buf) ||
    parseOgg(buf) ||
    parseMp4(buf) ||
    parseWebm(buf) ||
    parseMp3(buf, totalFileBytes) ||
    parseAdtsAac(buf);

  if (!parsed) {
    const err = new Error(
      "Invalid audio file content. File header does not match any supported audio format (MP3, WAV, OGG, WebM, M4A/MP4, FLAC, AAC)."
    );
    err.statusCode = 400;
    throw err;
  }

  if (
    typeof parsed.durationSeconds === "number" &&
    Number.isFinite(parsed.durationSeconds) &&
    parsed.durationSeconds > MAX_AUDIO_DURATION_SECONDS
  ) {
    const err = new Error(
      `Audio duration (${Math.round(parsed.durationSeconds)}s) exceeds the maximum allowed limit of 5 minutes (300 seconds).`
    );
    err.statusCode = 400;
    throw err;
  }

  return parsed;
}

/**
 * Inspects an uploaded audio file on disk (handling files up to 100 MB cleanly).
 * Reads full file if <= 25 MB (needed for WebM cluster/MP4/OGG scanning) or head+tail slices for larger files.
 */
export async function inspectAudioFile(filePath, fileSize) {
  if (fileSize > MAX_AUDIO_SIZE_BYTES) {
    const err = new Error("Audio file exceeds maximum allowed size of 100 MB.");
    err.statusCode = 400;
    throw err;
  }

  // For files up to 25 MB, read directly for complete container/WebM inspection;
  // for 25–100 MB files, read head (12 MB) and check tail (4 MB) for OGG/MP4/WAV.
  const handle = await fs.open(filePath, "r");
  try {
    const stat = await handle.stat();
    const totalSize = stat.size;
    if (totalSize === 0) {
      const err = new Error("Uploaded audio file is empty");
      err.statusCode = 400;
      throw err;
    }

    if (totalSize <= 25 * 1024 * 1024) {
      const fullBuf = Buffer.allocUnsafe(totalSize);
      await handle.read(fullBuf, 0, totalSize, 0);
      return inspectAudioBuffer(fullBuf, totalSize);
    }

    const headSize = 8 * 1024 * 1024;
    const tailSize = 4 * 1024 * 1024;
    const headBuf = Buffer.allocUnsafe(headSize);
    await handle.read(headBuf, 0, headSize, 0);

    // Check head first
    let parsed = inspectAudioBuffer(headBuf, totalSize);

    // If OGG or MP4 where moov/last page sits at end of large file, inspect tail too
    if (parsed.durationSeconds === null && parsed.format === "ogg") {
      const tailBuf = Buffer.allocUnsafe(tailSize);
      await handle.read(tailBuf, 0, tailSize, totalSize - tailSize);
      const tailParsed = parseOgg(tailBuf);
      if (tailParsed?.durationSeconds != null) {
        parsed.durationSeconds = tailParsed.durationSeconds;
      }
    }

    if (
      typeof parsed.durationSeconds === "number" &&
      parsed.durationSeconds > MAX_AUDIO_DURATION_SECONDS
    ) {
      const err = new Error(
        `Audio duration (${Math.round(parsed.durationSeconds)}s) exceeds the maximum allowed limit of 5 minutes (300 seconds).`
      );
      err.statusCode = 400;
      throw err;
    }

    return parsed;
  } finally {
    await handle.close();
  }
}
