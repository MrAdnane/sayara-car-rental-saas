import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  nextTheme,
  resolveTheme,
} from "./theme";

describe("resolveTheme", () => {
  it("defaults to dark when nothing is saved", () => {
    expect(DEFAULT_THEME).toBe("dark");
    expect(resolveTheme(null)).toBe("dark");
    expect(resolveTheme(undefined)).toBe("dark");
    expect(resolveTheme("")).toBe("dark");
  });

  it("honours a saved choice", () => {
    expect(resolveTheme("dark")).toBe("dark");
    expect(resolveTheme("light")).toBe("light");
  });

  it("falls back to dark for anything unexpected", () => {
    expect(resolveTheme("LIGHT")).toBe("dark");
    expect(resolveTheme("system")).toBe("dark");
    expect(resolveTheme("blue")).toBe("dark");
  });

  it("uses the documented storage key", () => {
    expect(THEME_STORAGE_KEY).toBe("sayara-theme");
  });
});

describe("nextTheme", () => {
  it("flips between dark and light", () => {
    expect(nextTheme("dark")).toBe("light");
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme(nextTheme("dark"))).toBe("dark");
  });
});
