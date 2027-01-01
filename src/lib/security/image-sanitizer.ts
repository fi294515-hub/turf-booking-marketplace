import "server-only";

import { createHash } from "node:crypto";

import { ValidationError } from "@/lib/errors";

export const MIN_EVIDENCE_BYTES = 100;
export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MIN_IMAGE_DIMENSION = 50;
export const MAX_IMAGE_DIMENSION = 4096;
export const MAX_IMAGE_PIXELS = 4096 * 4096; // 16.7 MP

export interface SanitizedImageResult {
  buffer: Buffer;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  extension: "jpg" | "png" | "webp";
  width: number;
  height: number;
  sha256: string;
  strippedMetadataBytes: number;
}

function detectMimeFromMagicBytes(
  buffer: Buffer,
): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buffer.length < 16) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

function assertSafeDimensions(width: number, height: number): void {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < MIN_IMAGE_DIMENSION ||
    height < MIN_IMAGE_DIMENSION
  ) {
    throw new ValidationError(
      `Image dimensions are too small (minimum ${MIN_IMAGE_DIMENSION}x${MIN_IMAGE_DIMENSION} pixels).`,
    );
  }
  if (
    width > MAX_IMAGE_DIMENSION ||
    height > MAX_IMAGE_DIMENSION ||
    width * height > MAX_IMAGE_PIXELS
  ) {
    throw new ValidationError(
      `Image dimensions exceed allowed maximum (${MAX_IMAGE_DIMENSION}x${MAX_IMAGE_DIMENSION} pixels).`,
    );
  }
}

/**
 * Parses JPEG dimensions from SOF markers and strips APP1-APP15 (EXIF/XMP/IPTC/ICC)
 * and COM (comment) metadata segments while keeping image scan data intact.
 */
function sanitizeJpeg(buffer: Buffer): {
  buffer: Buffer;
  width: number;
  height: number;
} {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    throw new ValidationError("Corrupted JPEG header.");
  }

  const outChunks: Buffer[] = [buffer.subarray(0, 2)]; // SOI
  let offset = 2;
  let width = 0;
  let height = 0;

  while (offset + 1 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      throw new ValidationError("Malformed JPEG segment structure.");
    }
    while (offset < buffer.length && buffer[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buffer.length) break;

    const marker = buffer[offset];
    offset += 1;

    // EOI or standalone restart markers
    if (marker === 0xd9) {
      outChunks.push(Buffer.from([0xff, 0xd9]));
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      outChunks.push(Buffer.from([0xff, marker]));
      continue;
    }

    // Start of Scan (SOS): copy SOS + remaining entropy-coded image data verbatim
    if (marker === 0xda) {
      outChunks.push(buffer.subarray(offset - 2));
      break;
    }

    if (offset + 2 > buffer.length) {
      throw new ValidationError("Truncated JPEG segment.");
    }
    const segLen = buffer.readUInt16BE(offset);
    if (segLen < 2 || offset + segLen > buffer.length) {
      throw new ValidationError("Invalid JPEG segment length.");
    }

    // SOF0, SOF1, SOF2, SOF3 (baseline / extended / progressive / lossless)
    if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      if (segLen >= 7) {
        height = buffer.readUInt16BE(offset + 3);
        width = buffer.readUInt16BE(offset + 5);
      }
    }

    // Strip APP1..APP15 (EXIF, XMP, GPS, IPTC, ICC) and COM (comments); preserve APP0 (JFIF) and image tables
    const isMetadataSegment =
      (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;

    if (!isMetadataSegment) {
      outChunks.push(buffer.subarray(offset - 2, offset + segLen));
    }

    offset += segLen;
  }

  assertSafeDimensions(width, height);
  return {
    buffer: Buffer.concat(outChunks),
    width,
    height,
  };
}

/**
 * Parses PNG IHDR dimensions and keeps ONLY critical + safe color chunks
 * (`IHDR`, `PLTE`, `tRNS`, `sRGB`, `gAMA`, `IDAT`, `IEND`), stripping `eXIf`,
 * `tEXt`, `zTXt`, `iTXt`, `tIME`, and other ancillary metadata chunks.
 */
function sanitizePng(buffer: Buffer): {
  buffer: Buffer;
  width: number;
  height: number;
} {
  if (buffer.length < 33) {
    throw new ValidationError("Corrupted PNG image.");
  }

  const ALLOWED_PNG_CHUNKS = new Set([
    "IHDR",
    "PLTE",
    "tRNS",
    "sRGB",
    "gAMA",
    "IDAT",
    "IEND",
  ]);

  const outChunks: Buffer[] = [buffer.subarray(0, 8)]; // 8-byte PNG signature
  let offset = 8;
  let width = 0;
  let height = 0;
  let sawIend = false;

  while (offset + 12 <= buffer.length) {
    const chunkLen = buffer.readUInt32BE(offset);
    const chunkType = buffer.subarray(offset + 4, offset + 8).toString("ascii");
    const totalChunkBytes = 12 + chunkLen;

    if (offset + totalChunkBytes > buffer.length) {
      throw new ValidationError("Truncated PNG chunk.");
    }

    if (chunkType === "IHDR") {
      if (chunkLen < 13) {
        throw new ValidationError("Invalid PNG IHDR chunk.");
      }
      width = buffer.readUInt32BE(offset + 8);
      height = buffer.readUInt32BE(offset + 12);
    }

    if (ALLOWED_PNG_CHUNKS.has(chunkType)) {
      outChunks.push(buffer.subarray(offset, offset + totalChunkBytes));
    }

    offset += totalChunkBytes;
    if (chunkType === "IEND") {
      sawIend = true;
      break;
    }
  }

  if (!sawIend) {
    throw new ValidationError("Incomplete PNG image (missing IEND chunk).");
  }

  assertSafeDimensions(width, height);
  return {
    buffer: Buffer.concat(outChunks),
    width,
    height,
  };
}

/**
 * Parses WebP dimensions (`VP8 `, `VP8L`, `VP8X`) and strips `EXIF` and `XMP `
 * RIFF sub-chunks from extended WebP containers.
 */
function sanitizeWebp(buffer: Buffer): {
  buffer: Buffer;
  width: number;
  height: number;
} {
  if (buffer.length < 30) {
    throw new ValidationError("Corrupted WebP image.");
  }

  let width = 0;
  let height = 0;
  const keptChunks: Buffer[] = [];
  let vp8xChunkIndex = -1;
  let offset = 12; // Skip 'RIFF' + size + 'WEBP'

  while (offset + 8 <= buffer.length) {
    const fourCC = buffer.subarray(offset, offset + 4).toString("ascii");
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const paddedSize = chunkSize + (chunkSize % 2);
    const end = offset + 8 + paddedSize;

    if (end > buffer.length) {
      throw new ValidationError("Truncated WebP RIFF chunk.");
    }

    if (fourCC === "VP8X" && chunkSize >= 10) {
      width =
        1 +
        (buffer[offset + 12] |
          (buffer[offset + 13] << 8) |
          (buffer[offset + 14] << 16));
      height =
        1 +
        (buffer[offset + 15] |
          (buffer[offset + 16] << 8) |
          (buffer[offset + 17] << 16));
      vp8xChunkIndex = keptChunks.length;
      const copy = Buffer.from(buffer.subarray(offset, end));
      // Clear EXIF (bit 3 = 0x08) and XMP (bit 2 = 0x04) flags in VP8X header byte
      copy[8] = copy[8] & ~(0x08 | 0x04);
      keptChunks.push(copy);
    } else if (fourCC === "VP8 " && chunkSize >= 10) {
      // Keyframe start code 0x9d 0x01 0x2a at payload bytes 3..5
      if (
        buffer[offset + 11] === 0x9d &&
        buffer[offset + 12] === 0x01 &&
        buffer[offset + 13] === 0x2a
      ) {
        width = buffer.readUInt16LE(offset + 14) & 0x3fff;
        height = buffer.readUInt16LE(offset + 16) & 0x3fff;
      }
      keptChunks.push(buffer.subarray(offset, end));
    } else if (fourCC === "VP8L" && chunkSize >= 5) {
      if (buffer[offset + 8] === 0x2f) {
        const bits = buffer.readUInt32LE(offset + 9);
        width = (bits & 0x3fff) + 1;
        height = ((bits >> 14) & 0x3fff) + 1;
      }
      keptChunks.push(buffer.subarray(offset, end));
    } else if (fourCC !== "EXIF" && fourCC !== "XMP ") {
      keptChunks.push(buffer.subarray(offset, end));
    }

    offset = end;
  }

  assertSafeDimensions(width, height);

  if (keptChunks.length === 0) {
    throw new ValidationError("WebP image contains no valid media chunks.");
  }

  // Reconstruct RIFF header with accurate file size
  const payload = Buffer.concat(keptChunks);
  const riffHeader = Buffer.alloc(12);
  riffHeader.write("RIFF", 0, "ascii");
  riffHeader.writeUInt32LE(4 + payload.length, 4);
  riffHeader.write("WEBP", 8, "ascii");

  // Keep lint happy if VP8X was present
  void vp8xChunkIndex;

  return {
    buffer: Buffer.concat([riffHeader, payload]),
    width,
    height,
  };
}

/**
 * Inspects binary image content (magic bytes + dimensions), rejects oversized or
 * malformed files, strips EXIF/XMP/comment metadata server-side, and computes
 * SHA-256 on the sanitized image payload.
 */
export function sanitizePaymentEvidenceImage(
  rawBuffer: Buffer,
): SanitizedImageResult {
  if (rawBuffer.length < MIN_EVIDENCE_BYTES) {
    throw new ValidationError("Uploaded evidence file is empty or corrupted.");
  }
  if (rawBuffer.length > MAX_EVIDENCE_BYTES) {
    throw new ValidationError("Payment evidence image must be 5 MB or less.");
  }

  const mimeType = detectMimeFromMagicBytes(rawBuffer);
  if (!mimeType) {
    throw new ValidationError(
      "Uploaded file contents do not match a valid JPEG, PNG, or WebP image.",
    );
  }

  const sanitized =
    mimeType === "image/jpeg"
      ? sanitizeJpeg(rawBuffer)
      : mimeType === "image/png"
        ? sanitizePng(rawBuffer)
        : sanitizeWebp(rawBuffer);

  const sha256 = createHash("sha256").update(sanitized.buffer).digest("hex");
  const extension =
    mimeType === "image/png"
      ? "png"
      : mimeType === "image/webp"
        ? "webp"
        : "jpg";

  return {
    buffer: sanitized.buffer,
    mimeType,
    extension,
    width: sanitized.width,
    height: sanitized.height,
    sha256,
    strippedMetadataBytes: Math.max(0, rawBuffer.length - sanitized.buffer.length),
  };
}
