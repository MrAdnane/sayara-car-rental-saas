import { describe, expect, it } from "vitest";
import {
  agencyActions,
  clientActions,
  formatReservationDate,
  holdExpiryText,
  reservationStatusLabel,
  reservationStatusTone,
} from "./reservations";

describe("reservation status labels", () => {
  it("labels every status in French", () => {
    expect(reservationStatusLabel("pending")).toMatch(/attente/);
    expect(reservationStatusLabel("confirmed")).toBe("Confirmée");
    expect(reservationStatusLabel("in_progress")).toMatch(/en cours/);
    expect(reservationStatusLabel("expired")).toMatch(/expirée/);
  });

  it("tones stay in the palette families", () => {
    expect(reservationStatusTone("confirmed")).toBe("green");
    expect(reservationStatusTone("pending")).toBe("sand");
    expect(reservationStatusTone("rejected")).toBe("danger");
    expect(reservationStatusTone("completed")).toBe("muted");
  });
});

describe("client actions", () => {
  it("can cancel pending and confirmed, nothing else", () => {
    expect(clientActions({ status: "pending" })).toHaveLength(1);
    expect(clientActions({ status: "confirmed" })[0].status).toBe(
      "cancelled_client",
    );
    expect(clientActions({ status: "in_progress" })).toHaveLength(0);
    expect(clientActions({ status: "completed" })).toHaveLength(0);
    expect(clientActions({ status: "expired" })).toHaveLength(0);
  });
});

describe("agency actions", () => {
  const starts = "2026-12-20T09:00:00.000Z";

  it("pending can be confirmed or refused", () => {
    const actions = agencyActions({ status: "pending", starts_at: starts });
    expect(actions.map((a) => a.status)).toEqual(["confirmed", "rejected"]);
  });

  it("pickup is disabled more than 12h before the start", () => {
    const early = agencyActions(
      { status: "confirmed", starts_at: starts },
      new Date("2026-12-18T09:00:00.000Z"),
    );
    expect(early[0].status).toBe("in_progress");
    expect(early[0].disabled).toBe(true);
    expect(early[0].disabledReason).toBeTruthy();

    const sameMorning = agencyActions(
      { status: "confirmed", starts_at: starts },
      new Date("2026-12-20T08:00:00.000Z"),
    );
    expect(sameMorning[0].disabled).toBe(false);
  });

  it("in progress can only be closed; final states have no actions", () => {
    expect(
      agencyActions({ status: "in_progress", starts_at: starts }).map(
        (a) => a.status,
      ),
    ).toEqual(["completed"]);
    expect(agencyActions({ status: "rejected", starts_at: starts })).toEqual(
      [],
    );
    expect(
      agencyActions({ status: "cancelled_client", starts_at: starts }),
    ).toEqual([]);
  });
});

describe("hold expiry text", () => {
  it("only pending reservations with a deadline get a text", () => {
    expect(
      holdExpiryText({ status: "confirmed", hold_expires_at: null }),
    ).toBeNull();
    const text = holdExpiryText(
      { status: "pending", hold_expires_at: "2026-12-14T21:00:00.000Z" },
      new Date("2026-12-13T21:00:00.000Z"),
    );
    expect(text).toMatch(/Réponse de l'agence attendue/);
    const passed = holdExpiryText(
      { status: "pending", hold_expires_at: "2026-12-13T20:00:00.000Z" },
      new Date("2026-12-13T21:00:00.000Z"),
    );
    expect(passed).toMatch(/dépassé/);
  });
});

describe("date formatting", () => {
  it("formats in French, agency timezone", () => {
    const text = formatReservationDate("2026-12-14T09:00:00.000Z");
    expect(text).toMatch(/14/);
    expect(text).toMatch(/2026/);
  });
});
