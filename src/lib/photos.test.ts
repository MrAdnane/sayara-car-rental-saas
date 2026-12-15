import { describe, expect, it } from "vitest";
import {
  MAX_PHOTO_BYTES,
  RESIZE_ATTEMPTS,
  buildGalleryUrls,
  estimateDataUriBytes,
  fitDimensions,
  isLocalPhoto,
  isUploadedPhoto,
  isValidPhotoUrl,
} from "./photos";
import type { VehiclePhoto } from "./types";

function photo(id: string, url: string, isPrimary = false): VehiclePhoto {
  return { id, url, sort_order: 0, is_primary: isPrimary };
}

describe("isValidPhotoUrl", () => {
  it("accepts empty, http(s), local paths and small data URIs", () => {
    expect(isValidPhotoUrl("")).toBe(true);
    expect(isValidPhotoUrl("https://example.com/car.jpg")).toBe(true);
    expect(isValidPhotoUrl("http://example.com/car.jpg")).toBe(true);
    expect(isValidPhotoUrl("/cars/dacia-logan.webp")).toBe(true);
    expect(isValidPhotoUrl("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
  });

  it("rejects javascript:, protocol-relative, ftp and free text", () => {
    expect(isValidPhotoUrl("javascript:alert(1)")).toBe(false);
    expect(isValidPhotoUrl("//evil.example/x.jpg")).toBe(false);
    expect(isValidPhotoUrl("ftp://x/y.jpg")).toBe(false);
    expect(isValidPhotoUrl("pas une adresse")).toBe(false);
    expect(isValidPhotoUrl("data:image/gif;base64,R0lGODlh")).toBe(false);
    expect(isValidPhotoUrl("data:text/html;base64,PGI+")).toBe(false);
  });

  it("rejects a data URI over the 600 KB cap", () => {
    const big = `data:image/jpeg;base64,${"A".repeat(
      Math.ceil(((MAX_PHOTO_BYTES + 1024) * 4) / 3),
    )}`;
    expect(isValidPhotoUrl(big)).toBe(false);
  });
});

describe("estimateDataUriBytes", () => {
  it("estimates decoded size including padding", () => {
    // "bonjour" = 7 bytes.
    const uri = `data:image/png;base64,${btoa("bonjour")}`;
    expect(estimateDataUriBytes(uri)).toBe(7);
    expect(estimateDataUriBytes("https://example.com/x.jpg")).toBe(0);
  });
});

describe("fitDimensions", () => {
  it("scales the long side down to the cap, keeping ratio", () => {
    expect(fitDimensions(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitDimensions(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitDimensions(3200, 1600, 1280)).toEqual({
      width: 1280,
      height: 640,
    });
  });

  it("never upscales and survives empty input", () => {
    expect(fitDimensions(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitDimensions(0, 600)).toEqual({ width: 0, height: 0 });
  });

  it("resize attempts go down in size/quality", () => {
    for (let i = 1; i < RESIZE_ATTEMPTS.length; i += 1) {
      const previous = RESIZE_ATTEMPTS[i - 1];
      const current = RESIZE_ATTEMPTS[i];
      expect(
        current.maxDimension < previous.maxDimension ||
          current.quality < previous.quality,
      ).toBe(true);
    }
    expect(RESIZE_ATTEMPTS[0].maxDimension).toBe(1600);
  });
});

describe("buildGalleryUrls", () => {
  const a = photo("a", "data:image/png;base64,AAA=", true);
  const b = photo("b", "data:image/png;base64,BBB=");

  it("primary gallery photo leads, without duplication", () => {
    expect(buildGalleryUrls(a.url, [a, b])).toEqual([a.url, b.url]);
  });

  it("URL primary leads, gallery follows", () => {
    expect(buildGalleryUrls("https://example.com/x.jpg", [a, b])).toEqual([
      "https://example.com/x.jpg",
      a.url,
      b.url,
    ]);
  });

  it("no primary: gallery alone; nothing: empty", () => {
    expect(buildGalleryUrls(null, [a, b])).toEqual([a.url, b.url]);
    expect(buildGalleryUrls("/cars/dacia-logan.webp", [])).toEqual([
      "/cars/dacia-logan.webp",
    ]);
    expect(buildGalleryUrls(null, [])).toEqual([]);
  });
});

describe("photo kind helpers", () => {
  it("distinguish seeded local, uploaded and URL photos", () => {
    expect(isLocalPhoto("/cars/vw-golf.webp")).toBe(true);
    expect(isLocalPhoto("https://example.com/x.jpg")).toBe(false);
    expect(isLocalPhoto(null)).toBe(false);
    expect(isUploadedPhoto("data:image/webp;base64,AAAA")).toBe(true);
    expect(isUploadedPhoto("/cars/vw-golf.webp")).toBe(false);
  });
});
