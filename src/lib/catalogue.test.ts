import { describe, expect, it } from "vitest";
import {
  defaultSearchDates,
  estimateTotal,
  filterDemoVehicles,
  filtersFromSearchParams,
  filtersToSearchParams,
  formatMad,
  heroSearchPath,
  parseDateInput,
  rentalDays,
  silhouetteKind,
  sortVehicles,
  validateSearchDates,
  type CatalogueFilters,
} from "./catalogue";
import { demoVehicles } from "./demoCatalogue";

const baseFilters: CatalogueFilters = {
  pickup: "2026-12-20",
  returnDate: "2026-12-23",
  city: "",
  category: "",
  transmission: "",
  fuel: "",
  minSeats: "",
  maxPrice: "",
  sort: "prix-asc",
};

describe("search dates", () => {
  it("defaults to tomorrow and three days later", () => {
    expect(defaultSearchDates(new Date(2026, 11, 13))).toEqual({
      pickup: "2026-12-14",
      returnDate: "2026-12-17",
    });
  });

  it("rejects impossible calendar dates", () => {
    expect(parseDateInput("2026-02-31")).toBeNull();
    expect(parseDateInput("13/12/2026")).toBeNull();
    expect(parseDateInput("2026-12-13")).not.toBeNull();
  });

  it("counts whole rental days", () => {
    expect(rentalDays("2026-12-20", "2026-12-23")).toBe(3);
    expect(rentalDays("2026-12-23", "2026-12-20")).toBe(-3);
  });

  it("validates past pickup, reversed and over-long periods", () => {
    const today = new Date(2026, 11, 13);
    expect(validateSearchDates("2026-12-12", "2026-12-15", today).pickup)
      .toContain("passé");
    expect(validateSearchDates("2026-12-20", "2026-12-20", today).returnDate)
      .toContain("après le départ");
    expect(validateSearchDates("2026-12-20", "2027-04-01", today).returnDate)
      .toContain("90 jours");
    expect(validateSearchDates("2026-12-20", "2026-12-23", today)).toEqual({});
  });
});

describe("price estimate", () => {
  it("multiplies days by the daily price, deposit excluded", () => {
    expect(estimateTotal({ daily_price: 250 }, 3)).toBe(750);
    expect(estimateTotal({ daily_price: 250 }, 0)).toBe(0);
  });

  it("formats dirhams the French way", () => {
    expect(formatMad(250)).toBe("250 MAD");
    expect(formatMad(1200)).toContain("MAD");
    expect(formatMad(1200)).toMatch(/1.200/);
  });
});

describe("demo filtering and sorting", () => {
  it("mirrors the seeded fleet: 15 vehicles, cheapest first", () => {
    const result = filterDemoVehicles(demoVehicles, baseFilters);
    expect(result).toHaveLength(15);
    expect(result[0].model).toBe("Picanto");
    expect(result[0].daily_price).toBe(220);
  });

  it("filters by city, category, price, seats, gearbox and fuel", () => {
    expect(
      filterDemoVehicles(demoVehicles, { ...baseFilters, city: "Agadir" }),
    ).toHaveLength(5);
    expect(
      filterDemoVehicles(demoVehicles, { ...baseFilters, category: "SUV" }),
    ).toHaveLength(4);
    expect(
      filterDemoVehicles(demoVehicles, { ...baseFilters, maxPrice: "300" }),
    ).toHaveLength(4);
    const sevenSeats = filterDemoVehicles(demoVehicles, {
      ...baseFilters,
      minSeats: "7",
    });
    expect(sevenSeats.map((v) => v.model)).toEqual(["Jogger"]);
    expect(
      filterDemoVehicles(demoVehicles, {
        ...baseFilters,
        transmission: "automatic",
        fuel: "hybrid",
      }),
    ).toHaveLength(2);
  });

  it("sorts by descending price on request", () => {
    const result = sortVehicles(demoVehicles, "prix-desc");
    expect(result[0].model).toBe("Evoque");
    expect(result[result.length - 1].model).toBe("Picanto");
  });
});

describe("silhouette kind", () => {
  it("picks a shape from the model, seats, then category", () => {
    const byModel = (model: string) =>
      demoVehicles.find((v) => v.model === model)!;
    expect(silhouetteKind(byModel("Picanto"))).toBe("citadine");
    expect(silhouetteKind(byModel("Logan"))).toBe("berline");
    expect(silhouetteKind(byModel("Duster"))).toBe("suv");
    // Evoque is "Prestige" in the seed but still an SUV shape.
    expect(silhouetteKind(byModel("Evoque"))).toBe("suv");
    expect(silhouetteKind(byModel("Jogger"))).toBe("utilitaire");
  });
});

describe("URL parameters", () => {
  it("round-trips filters through the query string", () => {
    const filters: CatalogueFilters = {
      ...baseFilters,
      city: "Agadir",
      category: "SUV",
      transmission: "automatic",
      sort: "prix-desc",
    };
    const params = filtersToSearchParams(filters);
    expect(params.get("depart")).toBe("2026-12-20");
    expect(params.get("ville")).toBe("Agadir");
    expect(filtersFromSearchParams(params)).toEqual(filters);
  });

  it("falls back to default dates and ascending sort", () => {
    const filters = filtersFromSearchParams(
      new URLSearchParams("tri=nimporte-quoi"),
      new Date(2026, 11, 13),
    );
    expect(filters.pickup).toBe("2026-12-14");
    expect(filters.returnDate).toBe("2026-12-17");
    expect(filters.sort).toBe("prix-asc");
    expect(filters.city).toBe("");
  });
});

describe("hero search card URL", () => {
  it("carries dates and city to the catalogue", () => {
    expect(heroSearchPath("Marrakech", "2026-12-20", "2026-12-23")).toBe(
      "/vehicules?depart=2026-12-20&retour=2026-12-23&ville=Marrakech",
    );
  });

  it("omits the city when every city is selected", () => {
    const path = heroSearchPath("", "2026-12-20", "2026-12-23");
    expect(path).toBe("/vehicules?depart=2026-12-20&retour=2026-12-23");
    const filters = filtersFromSearchParams(
      new URLSearchParams(path.split("?")[1]),
    );
    expect(filters.pickup).toBe("2026-12-20");
    expect(filters.returnDate).toBe("2026-12-23");
    expect(filters.city).toBe("");
  });

  it("validates hero dates in English too", () => {
    const errors = validateSearchDates(
      "2026-12-20",
      "2026-12-20",
      new Date(2026, 11, 13),
      "en",
    );
    expect(errors.returnDate).toContain("at least 1 day");
  });
});
