import { describe, expect, it } from "vitest";
import {
  balanceDue,
  canRecordPayment,
  fuelLevelLabel,
  paidTotal,
  paymentMethodLabel,
  paymentStatusFor,
  paymentStatusLabel,
  todayInCasablanca,
  validateCategoryName,
  validateInspectionForm,
  validatePaymentForm,
  validateTeamEmail,
} from "./rental";

describe("payment money logic", () => {
  it("sums paid payments in centimes without float drift", () => {
    const payments = [
      { amount: 0.1, status: "paid" as const },
      { amount: 0.2, status: "paid" as const },
      { amount: 50, status: "refunded" as const },
    ];
    expect(paidTotal(payments)).toBe(0.3);
    expect(balanceDue(100, payments)).toBe(99.7);
    expect(balanceDue(0.3, payments)).toBe(0);
  });

  it("maps paid amounts to unpaid / partially paid / paid", () => {
    expect(paymentStatusFor(750, 0)).toBe("unpaid");
    expect(paymentStatusFor(750, 300)).toBe("deposit_paid");
    expect(paymentStatusFor(750, 750)).toBe("paid");
    // The label must not confuse partial payment with the caution.
    expect(paymentStatusLabel("deposit_paid")).toBe("Partiellement payé");
    expect(paymentStatusLabel("deposit_paid", "en")).toBe("Partially paid");
  });

  it("only confirmed, in-progress and completed rentals take payments", () => {
    expect(canRecordPayment("confirmed")).toBe(true);
    expect(canRecordPayment("in_progress")).toBe(true);
    expect(canRecordPayment("completed")).toBe(true);
    for (const status of [
      "pending",
      "rejected",
      "cancelled_client",
      "cancelled_agency",
      "expired",
      "no_show",
    ] as const) {
      expect(canRecordPayment(status), status).toBe(false);
    }
  });

  it("labels methods and fuel levels in both languages", () => {
    expect(paymentMethodLabel("cash")).toBe("Espèces");
    expect(paymentMethodLabel("card_on_site", "en")).toBe("Card at the agency");
    expect(fuelLevelLabel("three_quarters")).toBe("Trois quarts");
    expect(fuelLevelLabel("empty", "en")).toBe("Empty");
  });
});

describe("inspection form validation", () => {
  const valid = { odometer_km: "72400", fuel_level: "full" as const, notes: "" };

  it("accepts a whole odometer reading", () => {
    expect(validateInspectionForm(valid)).toEqual({});
    expect(
      validateInspectionForm({ ...valid, odometer_km: "72650" }, "fr", 72400, "return"),
    ).toEqual({});
  });

  it("rejects empty, fractional and negative readings", () => {
    for (const odometer_km of ["", "72400.5", "-1", "abc", "2000001"]) {
      expect(
        validateInspectionForm({ ...valid, odometer_km }).odometer_km,
        odometer_km,
      ).toBeTruthy();
    }
  });

  it("refuses a return reading below the pickup one, both directions", () => {
    const lower = validateInspectionForm(
      { ...valid, odometer_km: "72000" },
      "fr",
      72400,
      "return",
    );
    expect(lower.odometer_km).toMatch(/72400/);
    // Correcting the pickup above a known return is refused too.
    const corrected = validateInspectionForm(
      { ...valid, odometer_km: "73000" },
      "fr",
      null,
      "pickup",
      72650,
    );
    expect(corrected.odometer_km).toBeTruthy();
  });
});

describe("payment form validation", () => {
  const valid = { amount: "300", method: "cash" as const, paid_at: "" };

  it("accepts a partial payment with no date (today)", () => {
    expect(validatePaymentForm(valid, 750)).toEqual({});
    expect(
      validatePaymentForm({ ...valid, amount: "750" }, 750),
    ).toEqual({});
  });

  it("rejects zero, negative and over-balance amounts", () => {
    for (const amount of ["", "0", "-50", "abc"]) {
      expect(validatePaymentForm({ ...valid, amount }, 750).amount).toBeTruthy();
    }
    const over = validatePaymentForm({ ...valid, amount: "751" }, 750);
    expect(over.amount).toMatch(/750/);
  });

  it("rejects a future payment date, accepts today and past", () => {
    const today = "2026-12-15";
    expect(
      validatePaymentForm({ ...valid, paid_at: "2026-12-16" }, 750, "fr", undefined, today)
        .paid_at,
    ).toBeTruthy();
    expect(
      validatePaymentForm({ ...valid, paid_at: today }, 750, "fr", undefined, today),
    ).toEqual({});
    expect(
      validatePaymentForm({ ...valid, paid_at: "2026-12-01" }, 750, "fr", undefined, today),
    ).toEqual({});
  });

  it("today is a Casablanca day, not a UTC day", () => {
    // 23:30 UTC in June is already the next day in Casablanca (UTC+1).
    expect(todayInCasablanca(new Date("2026-06-15T23:30:00.000Z"))).toBe(
      "2026-06-16",
    );
  });
});

describe("team and category form checks", () => {
  it("validates the agent e-mail", () => {
    expect(validateTeamEmail("agent@exemple.ma")).toBeNull();
    expect(validateTeamEmail("pas-un-email")).toBeTruthy();
    expect(validateTeamEmail("")).toBeTruthy();
  });

  it("validates category names between 2 and 60 characters", () => {
    expect(validateCategoryName("Familiale")).toBeNull();
    expect(validateCategoryName("X")).toBeTruthy();
    expect(validateCategoryName("  ")).toBeTruthy();
    expect(validateCategoryName("a".repeat(61))).toBeTruthy();
  });
});
