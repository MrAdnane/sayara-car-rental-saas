import { describe, expect, it } from "vitest";
import { resolveApiUrl } from "./api";

describe("resolveApiUrl", () => {
  it("uses the local API in development", () => {
    expect(resolveApiUrl(undefined, true)).toBe("http://localhost:4000");
  });

  it("uses the same origin in production (Vercel /api function)", () => {
    expect(resolveApiUrl(undefined, false)).toBe("");
  });

  it("honours an explicit VITE_API_URL override in both modes", () => {
    expect(resolveApiUrl("https://api.example.com/", true)).toBe(
      "https://api.example.com",
    );
    expect(resolveApiUrl("https://api.example.com", false)).toBe(
      "https://api.example.com",
    );
    expect(resolveApiUrl("", false)).toBe("");
  });
});
