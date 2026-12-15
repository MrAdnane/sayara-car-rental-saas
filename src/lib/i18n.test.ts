import { describe, expect, it } from "vitest";
import {
  categoryLabel,
  daysLabel,
  en,
  fr,
  localeFor,
  resolveLang,
  translate,
} from "./i18n";

describe("dictionary parity", () => {
  it("has exactly the same keys in French and English", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort());
  });

  it("has no empty translation", () => {
    for (const [key, value] of Object.entries(fr)) {
      expect(value.trim(), `fr ${key}`).not.toBe("");
    }
    for (const [key, value] of Object.entries(en)) {
      expect(value.trim(), `en ${key}`).not.toBe("");
    }
  });

  it("keeps the same {placeholders} in both languages", () => {
    const placeholders = (text: string) =>
      [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
    for (const key of Object.keys(fr) as (keyof typeof fr)[]) {
      expect(placeholders(en[key]), key).toEqual(placeholders(fr[key]));
    }
  });
});

describe("error boundary strings", () => {
  it("exist in both languages and actually differ", () => {
    for (const key of [
      "errorBoundary.eyebrow",
      "errorBoundary.title",
      "errorBoundary.text",
      "errorBoundary.reload",
      "errorBoundary.home",
    ] as const) {
      expect(fr[key].trim()).not.toBe("");
      expect(en[key].trim()).not.toBe("");
      expect(en[key]).not.toBe(fr[key]);
    }
  });
});

describe("resolveLang", () => {
  it("defaults to French and only accepts exact 'en'", () => {
    expect(resolveLang(null)).toBe("fr");
    expect(resolveLang(undefined)).toBe("fr");
    expect(resolveLang("fr")).toBe("fr");
    expect(resolveLang("EN")).toBe("fr");
    expect(resolveLang("en")).toBe("en");
  });
});

describe("translate", () => {
  it("returns the French and English strings", () => {
    expect(translate("fr", "nav.vehicles")).toBe("Véhicules");
    expect(translate("en", "nav.vehicles")).toBe("Vehicles");
  });

  it("interpolates variables and leaves unknown ones visible", () => {
    expect(
      translate("fr", "catalogue.resultsMany", { count: 5, days: "3 jours" }),
    ).toBe("5 véhicules disponibles pour 3 jours");
    expect(translate("en", "client.helloName", {})).toContain("{name}");
  });
});

describe("daysLabel / categoryLabel / localeFor", () => {
  it("pluralises days in both languages", () => {
    expect(daysLabel("fr", 1)).toBe("1 jour");
    expect(daysLabel("fr", 3)).toBe("3 jours");
    expect(daysLabel("en", 1)).toBe("1 day");
    expect(daysLabel("en", 3)).toBe("3 days");
  });

  it("translates known seed categories, keeps unknown ones as-is", () => {
    expect(categoryLabel("en", "Economique")).toBe("Economy");
    expect(categoryLabel("fr", "Economique")).toBe("Économique");
    expect(categoryLabel("en", "SUV")).toBe("SUV");
    expect(categoryLabel("en", "Familiale")).toBe("Familiale");
    expect(categoryLabel("en", null)).toBe("");
  });

  it("maps languages to Intl locales", () => {
    expect(localeFor("fr")).toBe("fr-FR");
    expect(localeFor("en")).toBe("en-GB");
  });
});
