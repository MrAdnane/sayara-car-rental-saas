import { describe, expect, it } from "vitest";
import {
  addDaysToKey,
  barWidthPercent,
  bucketByDay,
  buildWeek,
  formatAgeHours,
  formatPercent,
  formatWeekRange,
  localDateKey,
  mondayOfWeek,
  notificationTarget,
} from "./operations";
import type { PlanningReservation } from "./types";

function planningReservation(
  id: string,
  starts_at: string,
  ends_at: string,
): PlanningReservation {
  return {
    id,
    status: "confirmed",
    starts_at,
    ends_at,
    total_price: 600,
    hold_expires_at: null,
    created_at: starts_at,
    vehicle: { id: "v1", brand: "Dacia", model: "Logan", plate_number: "1-A-6" },
    client: { id: "c1", full_name: "Client Test", phone: null },
    pickup_branch_name: null,
    return_branch_name: null,
  };
}

describe("localDateKey (Africa/Casablanca)", () => {
  it("buckets a late-UTC pickup on the next Moroccan day (UTC+1)", () => {
    // June: Casablanca is UTC+1, so 23:30 UTC is 00:30 next day.
    expect(localDateKey("2026-06-15T23:30:00.000Z")).toBe("2026-06-16");
    expect(localDateKey("2026-06-15T22:30:00.000Z")).toBe("2026-06-15");
  });

  it("keeps the same day during Ramadan (UTC+0)", () => {
    // Late February 2026: clocks are back to UTC+0 for Ramadan.
    expect(localDateKey("2026-02-25T23:30:00.000Z")).toBe("2026-02-25");
  });
});

describe("week building", () => {
  it("starts weeks on Monday; Sunday belongs to the previous week", () => {
    // 2026-12-14 is a Monday, 2026-12-20 the Sunday after.
    expect(mondayOfWeek("2026-12-14")).toBe("2026-12-14");
    expect(mondayOfWeek("2026-12-20")).toBe("2026-12-14");
    expect(mondayOfWeek("2026-12-21")).toBe("2026-12-21");
  });

  it("crosses month and year boundaries", () => {
    expect(buildWeek("2026-12-31")).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
    expect(addDaysToKey("2028-02-28", 1)).toBe("2028-02-29"); // leap year
    expect(addDaysToKey("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("labels the week range", () => {
    expect(formatWeekRange("2026-12-14")).toContain("2026");
    expect(formatWeekRange("2026-12-14", "en")).toContain("2026");
  });
});

describe("bucketByDay", () => {
  const week = buildWeek("2026-06-15"); // Mon 15 .. Sun 21 June 2026

  it("puts a multi-day rental on every day it covers", () => {
    // Pickup Wed 17 June 09:00 Casablanca (08:00 UTC), return
    // Sat 20 June 09:00 Casablanca.
    const rental = planningReservation(
      "r1",
      "2026-06-17T08:00:00.000Z",
      "2026-06-20T08:00:00.000Z",
    );
    const days = bucketByDay([rental], week);
    const covered = days
      .filter((day) => day.reservations.length > 0)
      .map((day) => day.date);
    expect(covered).toEqual([
      "2026-06-17",
      "2026-06-18",
      "2026-06-19",
      "2026-06-20",
    ]);
  });

  it("a return at exactly local midnight ends the previous day", () => {
    // Return 2026-06-19 00:00 Casablanca = 2026-06-18T23:00Z.
    const rental = planningReservation(
      "r2",
      "2026-06-16T08:00:00.000Z",
      "2026-06-18T23:00:00.000Z",
    );
    const days = bucketByDay([rental], week);
    const covered = days
      .filter((day) => day.reservations.length > 0)
      .map((day) => day.date);
    expect(covered).toEqual(["2026-06-16", "2026-06-17", "2026-06-18"]);
  });

  it("clips rentals that start before the displayed week", () => {
    const rental = planningReservation(
      "r3",
      "2026-06-12T08:00:00.000Z",
      "2026-06-16T08:00:00.000Z",
    );
    const days = bucketByDay([rental], week);
    expect(days[0].reservations.map((r) => r.id)).toEqual(["r3"]);
    expect(days[1].reservations.map((r) => r.id)).toEqual(["r3"]);
    expect(days[2].reservations).toEqual([]);
  });

  it("sorts each day by pickup time", () => {
    const late = planningReservation(
      "late",
      "2026-06-15T14:00:00.000Z",
      "2026-06-16T08:00:00.000Z",
    );
    const early = planningReservation(
      "early",
      "2026-06-15T08:00:00.000Z",
      "2026-06-15T20:00:00.000Z",
    );
    const days = bucketByDay([late, early], week);
    expect(days[0].reservations.map((r) => r.id)).toEqual(["early", "late"]);
  });
});

describe("report formatting", () => {
  it("formats occupancy, with an honest dash for a null rate", () => {
    expect(formatPercent(null)).toBe("—");
    expect(formatPercent(0)).toContain("0");
    expect(formatPercent(0.425)).toContain("42");
    expect(formatPercent(1, "en")).toContain("100");
  });

  it("clamps bar widths", () => {
    expect(barWidthPercent(0, 10)).toBe(0);
    expect(barWidthPercent(5, 0)).toBe(0);
    expect(barWidthPercent(5, 10)).toBe(50);
    expect(barWidthPercent(20, 10)).toBe(100);
  });

  it("formats the pending age in minutes, hours, then days", () => {
    expect(formatAgeHours(null)).toBe("—");
    expect(formatAgeHours(0.5)).toBe("30 min");
    expect(formatAgeHours(5)).toBe("5 h");
    expect(formatAgeHours(24)).toBe("1 j");
    expect(formatAgeHours(52)).toBe("2 j 4 h");
    expect(formatAgeHours(52, "en")).toBe("2 d 4 h");
  });
});

describe("notificationTarget", () => {
  it("points every type at an existing section anchor", () => {
    expect(notificationTarget({ type: "pickup_today" })).toBe("planning");
    expect(notificationTarget({ type: "pending_reservation" })).toBe(
      "reservations-recues",
    );
    expect(notificationTarget({ type: "document_expired" })).toBe("ma-flotte");
    expect(notificationTarget({ type: "reservation_confirmed" })).toBe(
      "mes-reservations",
    );
    expect(notificationTarget({ type: "pickup_tomorrow" })).toBe(
      "mes-reservations",
    );
    expect(notificationTarget({ type: "agency_requests_pending" })).toBe(
      "demandes-agences",
    );
  });
});
