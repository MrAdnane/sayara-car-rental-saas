// Vehicle photo rules shared by the fleet form (photo_url) and the
// gallery upload endpoints.
//
// A primary photo (vehicles.photo_url) is one of:
//   - an http(s) URL the agency pasted,
//   - a same-origin local path (/cars/... seeded photos),
//   - an uploaded image as a data URI, mirrored from the primary
//     vehicle_photos row.
// Uploads are stored as data URIs in vehicle_photos.storage_path:
// no external storage provider in this scope, so the caps are strict
// (8 photos per vehicle, 600 KB stored each) and the declared type
// must match the file's magic bytes — a renamed file is refused.

import { ApiError } from "./http.js";

export const MAX_PHOTOS_PER_VEHICLE = 8;
export const MAX_PHOTO_BYTES = 600 * 1024;

const DATA_URI_RE =
  /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
const LOCAL_PATH_RE = /^\/([^/\s][^\s]*)?$/;

/** Image type from magic bytes, or null when it is not jpeg/png/webp. */
export function detectImageType(buffer) {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "jpeg";
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "png";
  }
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

/**
 * Validate an uploaded photo data URI. Returns { dataUri, type, bytes }
 * or throws a French ApiError (400 invalid, 413 too large).
 */
export function validatePhotoDataUri(value) {
  const dataUri = typeof value === "string" ? value.trim() : "";
  const match = DATA_URI_RE.exec(dataUri);
  if (!match) {
    throw new ApiError(
      400,
      "Photo invalide : envoyez une image JPEG, PNG ou WebP.",
    );
  }
  const [, declaredType, base64] = match;
  if (base64.length % 4 !== 0) {
    throw new ApiError(400, "Photo invalide : données d'image illisibles.");
  }
  const buffer = Buffer.from(base64, "base64");
  if (buffer.length === 0) {
    throw new ApiError(400, "Photo invalide : image vide.");
  }
  if (buffer.length > MAX_PHOTO_BYTES) {
    throw new ApiError(
      413,
      "Photo trop volumineuse : 600 Ko maximum après compression.",
    );
  }
  const detectedType = detectImageType(buffer);
  if (!detectedType || detectedType !== declaredType) {
    throw new ApiError(
      400,
      "Photo invalide : le contenu du fichier ne correspond pas à une image JPEG, PNG ou WebP.",
    );
  }
  return { dataUri, type: declaredType, bytes: buffer.length };
}

/**
 * Validate a vehicles.photo_url value coming from the fleet form.
 * Empty/null clears the photo. Returns the value to store, or null.
 */
export function validatePhotoUrl(value) {
  if (value === null || value === undefined) return null;
  const url = String(value).trim();
  if (url === "") return null;

  if (url.startsWith("data:")) {
    // Same rules as an upload (type, magic bytes, 600 KB cap). The
    // normal form body limit still applies on this route; the gallery
    // upload endpoint is the intended path for real files.
    return validatePhotoDataUri(url).dataUri;
  }
  if (LOCAL_PATH_RE.test(url) && url.length <= 500) {
    return url;
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new ApiError(400, "L'adresse de la photo est invalide.");
  }
  if (!["http:", "https:"].includes(parsed.protocol) || url.length > 2000) {
    throw new ApiError(
      400,
      "La photo doit être une adresse http ou https, un chemin local (/…) ou une image envoyée depuis la galerie.",
    );
  }
  return url;
}
