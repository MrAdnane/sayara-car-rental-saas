// Pure vehicle-photo logic: validation, client-side resize planning
// and gallery ordering. No React, no network — unit-tested in
// photos.test.ts. The API re-checks every rule server-side
// (backend/src/utils/photos.js); this layer only gives fast feedback
// and keeps uploads small before they leave the browser.

import type { VehiclePhoto } from "./types";

export const MAX_PHOTOS_PER_VEHICLE = 8;
export const MAX_PHOTO_BYTES = 600 * 1024;
export const MAX_PHOTO_DIMENSION = 1600;

const DATA_URI_RE =
  /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
const LOCAL_PATH_RE = /^\/([^/\s][^\s]*)?$/;

/** Decoded byte size of a base64 data URI, without decoding it. */
export function estimateDataUriBytes(dataUri: string): number {
  const match = DATA_URI_RE.exec(dataUri.trim());
  if (!match) return 0;
  const base64 = match[2];
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

/**
 * A primary photo value the API accepts: empty (no photo), an
 * http(s) URL, a same-origin local path (/cars/...) or an uploaded
 * data URI within the size cap. Protocol-relative //host is refused.
 */
export function isValidPhotoUrl(value: string): boolean {
  const url = value.trim();
  if (url === "") return true; // optional
  if (url.startsWith("data:")) {
    return (
      DATA_URI_RE.test(url) && estimateDataUriBytes(url) <= MAX_PHOTO_BYTES
    );
  }
  if (LOCAL_PATH_RE.test(url)) return url.length <= 500;
  try {
    const parsed = new URL(url);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      url.length <= 2000
    );
  } catch {
    return false;
  }
}

export function isLocalPhoto(photoUrl: string | null): boolean {
  return Boolean(photoUrl && LOCAL_PATH_RE.test(photoUrl));
}

export function isUploadedPhoto(photoUrl: string | null): boolean {
  return Boolean(photoUrl?.startsWith("data:image/"));
}

/**
 * Scale (width, height) down to fit maxDimension, keeping the ratio.
 * Never upscales: a small photo stays as it is.
 */
export function fitDimensions(
  width: number,
  height: number,
  maxDimension = MAX_PHOTO_DIMENSION,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 };
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Canvas re-encode attempts, best quality first: the gallery manager
 * tries each until the blob fits the 600 KB stored cap.
 */
export const RESIZE_ATTEMPTS: { maxDimension: number; quality: number }[] = [
  { maxDimension: 1600, quality: 0.82 },
  { maxDimension: 1600, quality: 0.68 },
  { maxDimension: 1280, quality: 0.68 },
  { maxDimension: 1024, quality: 0.6 },
  { maxDimension: 800, quality: 0.55 },
];

/**
 * Ordered photo URLs for the public detail page. The primary
 * photo_url comes first; gallery photos follow in API order
 * (primary first, then sort_order) without duplicating the primary.
 * When the agency replaced the primary by URL, that URL leads and
 * the gallery still shows after it.
 */
export function buildGalleryUrls(
  photoUrl: string | null,
  photos: VehiclePhoto[],
): string[] {
  const galleryUrls = photos.map((photo) => photo.url);
  if (!photoUrl) return galleryUrls;
  if (galleryUrls.includes(photoUrl)) {
    return [photoUrl, ...galleryUrls.filter((url) => url !== photoUrl)];
  }
  return [photoUrl, ...galleryUrls];
}
