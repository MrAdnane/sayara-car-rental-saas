// v1.1 pure logic: rate limiter windows and maintenance due rules.
// No database, no waiting: the limiter clock is injected.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  FixedWindowRateLimiter,
  retryHintFr,
} from "../src/utils/rateLimit.js";
import {
  maintenanceDue,
  validateMaintenanceRecord,
} from "../src/utils/maintenance.js";

describe("FixedWindowRateLimiter", () => {
  it("allows up to the limit, then refuses with a retry delay", () => {
    let now = 1_000_000;
    const limiter = new FixedWindowRateLimiter({
      limit: 3,
      windowMs: 60_000,
      now: () => now,
    });
    assert.equal(limiter.hit("ip").remaining, 2);
    assert.equal(limiter.hit("ip").remaining, 1);
    const third = limiter.hit("ip");
    assert.equal(third.allowed, true);
    assert.equal(third.remaining, 0);

    now += 10_000;
    const refused = limiter.hit("ip");
    assert.equal(refused.allowed, false);
    assert.equal(refused.retryAfterSeconds, 50);
  });

  it("keys are independent and the window resets", () => {
    let now = 0;
    const limiter = new FixedWindowRateLimiter({
      limit: 1,
      windowMs: 1000,
      now: () => now,
    });
    assert.equal(limiter.hit("a").allowed, true);
    assert.equal(limiter.hit("b").allowed, true);
    assert.equal(limiter.hit("a").allowed, false);
    now = 1001;
    assert.equal(limiter.hit("a").allowed, true);
  });

  it("reset forgets one key or everything", () => {
    const limiter = new FixedWindowRateLimiter({ limit: 1, windowMs: 1000 });
    limiter.hit("a");
    limiter.reset("a");
    assert.equal(limiter.hit("a").allowed, true);
    limiter.reset();
    assert.equal(limiter.hit("a").allowed, true);
  });

  it("retry hint is French and rounds up to minutes", () => {
    assert.equal(retryHintFr(1), "Réessayez dans 1 seconde.");
    assert.equal(retryHintFr(45), "Réessayez dans 45 secondes.");
    assert.equal(retryHintFr(61), "Réessayez dans 2 minutes.");
    assert.equal(retryHintFr(900), "Réessayez dans 15 minutes.");
  });
});

describe("maintenanceDue", () => {
  const today = "2026-12-15";

  it("no next-due at all is none", () => {
    assert.deepEqual(
      maintenanceDue({ next_due_km: null, next_due_date: null }, 68500, today),
      { status: "none", km_remaining: null, days_remaining: null },
    );
  });

  it("km threshold: 1000 due soon, 1001 ok, passed overdue, 0 due soon", () => {
    const record = { next_due_km: 69500, next_due_date: null };
    assert.equal(maintenanceDue(record, 68500, today).status, "due_soon");
    assert.equal(maintenanceDue(record, 68499, today).status, "ok");
    assert.equal(maintenanceDue(record, 69500, today).status, "due_soon");
    const overdue = maintenanceDue(record, 69501, today);
    assert.equal(overdue.status, "overdue");
    assert.equal(overdue.km_remaining, -1);
  });

  it("date threshold: 30 days due soon, 31 ok, yesterday overdue", () => {
    assert.equal(
      maintenanceDue({ next_due_date: "2027-01-14" }, 0, today).status,
      "due_soon",
    );
    assert.equal(
      maintenanceDue({ next_due_date: "2027-01-15" }, 0, today).status,
      "ok",
    );
    const overdue = maintenanceDue({ next_due_date: "2026-12-14" }, 0, today);
    assert.equal(overdue.status, "overdue");
    assert.equal(overdue.days_remaining, -1);
  });

  it("overdue on either trigger wins over due soon on the other", () => {
    const record = { next_due_km: 69000, next_due_date: "2026-12-01" };
    assert.equal(maintenanceDue(record, 68500, today).status, "overdue");
  });
});

describe("validateMaintenanceRecord", () => {
  const today = "2026-12-15";
  const valid = {
    service_date: "2026-11-01",
    type: "oil_change",
    odometer_km: 68000,
    provider: "Garage Atlas",
    cost: 450,
    next_due_km: 78000,
    next_due_date: "2027-05-01",
  };

  it("accepts a complete vidange record", () => {
    const values = validateMaintenanceRecord(valid, null, today);
    assert.equal(values.type, "oil_change");
    assert.equal(values.next_due_km, 78000);
  });

  it("refuses future dates, bad types and incoherent next-due", () => {
    const bad = [
      { ...valid, service_date: "2026-12-16" },
      { ...valid, service_date: "2026-02-31" },
      { ...valid, type: "vidange" },
      { ...valid, odometer_km: -1 },
      { ...valid, cost: -10 },
      { ...valid, next_due_km: 68000 },
      { ...valid, next_due_date: "2026-11-01" },
    ];
    for (const body of bad) {
      assert.throws(
        () => validateMaintenanceRecord(body, null, today),
        (error) => error.status === 400,
      );
    }
  });

  it("patch merges with the current record and null clears optionals", () => {
    const values = validateMaintenanceRecord(
      { cost: null, next_due_date: null },
      { ...valid, notes: "" },
      today,
    );
    assert.equal(values.cost, null);
    assert.equal(values.next_due_date, null);
    assert.equal(values.provider, "Garage Atlas");
  });
});
