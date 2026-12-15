// Reservation follow-up (Phase 9): inspections read/correction and
// manual payments.
//
// Rules that matter here:
// - Same isolation as the reservation routes: the client owner and
//   the owning agency's members can READ; everyone else gets 404.
//   Writes are agency-only — the client owner attempting one gets a
//   clear 403, another agency still gets 404.
// - Payments are MANUAL records of money received at the agency
//   (cash, bank transfer, card on site). There is no online payment
//   and this endpoint never claims one happened online.
// - deposit_paid on the reservation means "partially paid"
//   (0 < paid < total). It has nothing to do with the caution
//   (deposit), which is separate money held at the agency and never
//   counts toward the rental price. The name comes from the schema
//   enum; the UI labels it "Partiellement payé".
// - No refunds in this phase: a refund needs a cancellation-fee
//   policy first. payments.status therefore stays 'paid' and the
//   reservation never becomes 'refunded' through this API.

import { Router } from "express";
import { ApiError, asyncHandler } from "../utils/http.js";
import {
  expireStaleHolds,
  fromCentimes,
  loadReservationForActor,
  loadReservationObject,
  requireAgencyActor,
  toCentimes,
  toInspection,
  toPayment,
  upsertInspection,
  validateInspection,
} from "./reservations.js";

const PAYMENT_METHODS = ["cash", "bank_transfer", "card_on_site"];

// Money is recorded once the rental is real: confirmed, in
// progress or completed. A pending request has not been accepted
// yet (taking money then would force refunds on refusal), and
// cancelled / rejected / expired / no-show reservations are closed
// without a fee policy to charge against.
const PAYABLE_STATUSES = ["confirmed", "in_progress", "completed"];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Today in Morocco as YYYY-MM-DD (paid_at is a Moroccan date). */
function todayInCasablanca() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Casablanca",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const byType = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${byType.year}-${byType.month}-${byType.day}`;
}

/**
 * Validate the optional paid_at. Absent = now. A plain date
 * (YYYY-MM-DD, what the UI sends) is stored at midday UTC so it
 * displays as that same calendar day in Casablanca in every season
 * (UTC+1, or UTC+0 during Ramadan). Future dates are refused: a
 * payment cannot be recorded before it happens.
 */
function validatePaidAt(raw) {
  if (raw === undefined || raw === null || raw === "") {
    return new Date();
  }
  if (typeof raw !== "string") {
    throw new ApiError(400, "Date de paiement invalide.");
  }
  if (DATE_RE.test(raw)) {
    const [year, month, day] = raw.split("-").map(Number);
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (
      probe.getUTCFullYear() !== year ||
      probe.getUTCMonth() !== month - 1 ||
      probe.getUTCDate() !== day
    ) {
      throw new ApiError(400, "Date de paiement invalide.");
    }
    if (raw > todayInCasablanca()) {
      throw new ApiError(
        400,
        "La date de paiement ne peut pas être dans le futur.",
      );
    }
    return new Date(`${raw}T12:00:00.000Z`);
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new ApiError(400, "Date de paiement invalide.");
  }
  // Five minutes of clock skew between the agency's browser and
  // the server should not refuse a payment made "now".
  if (parsed.getTime() > Date.now() + 5 * 60_000) {
    throw new ApiError(
      400,
      "La date de paiement ne peut pas être dans le futur.",
    );
  }
  return parsed;
}

function validatePaymentBody(body) {
  const amount = body.amount;
  if (
    typeof amount !== "number" ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > 1_000_000
  ) {
    throw new ApiError(400, "Le montant du paiement doit être supérieur à 0 MAD.");
  }
  if (!PAYMENT_METHODS.includes(body.method)) {
    throw new ApiError(
      400,
      "Mode de paiement invalide (espèces, virement ou carte à l'agence).",
    );
  }
  return {
    amountCentimes: toCentimes(amount),
    method: body.method,
    paidAt: validatePaidAt(body.paid_at),
  };
}

/** unpaid / deposit_paid (= partially paid) / paid, from centimes. */
export function paymentStatusFor(totalCentimes, paidCentimes) {
  if (paidCentimes <= 0) return "unpaid";
  if (paidCentimes >= totalCentimes) return "paid";
  return "deposit_paid";
}

async function auditPayment(tx, { row, actorId, paymentId }) {
  await tx.query(
    `insert into audit_logs (agency_id, actor_id, action, entity, entity_id)
     values ($1, $2, 'payment.recorded', 'payment', $3)`,
    [row.agency_id, actorId, paymentId],
  );
}

export function createReservationOperationsRouter({ db, requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  // GET /api/reservations/:id/inspections — pickup + return, read-only.
  router.get(
    "/:id/inspections",
    asyncHandler(async (req, res) => {
      const { row } = await loadReservationForActor(db, req, req.params.id);
      const { rows } = await db.query(
        `select id, reservation_id, type, odometer_km, fuel_level, notes,
                created_at
         from inspections where reservation_id = $1`,
        [row.id],
      );
      const inspections = { pickup: null, return: null };
      for (const inspection of rows) {
        inspections[inspection.type] = toInspection(inspection);
      }
      res.json({ inspections });
    }),
  );

  // PUT /api/reservations/:id/inspections/:type — record or correct
  // an inspection after the fact (agency only). The pickup
  // inspection can be corrected while the rental runs or after it
  // closes; the return one only once completed. The odometer rule
  // (return >= pickup) applies in both directions.
  router.put(
    "/:id/inspections/:type",
    asyncHandler(async (req, res) => {
      const type = req.params.type;
      if (!["pickup", "return"].includes(type)) {
        throw new ApiError(404, "État des lieux introuvable.");
      }
      const access = await loadReservationForActor(db, req, req.params.id);
      requireAgencyActor(access);
      const { row } = access;

      const allowedStatuses =
        type === "pickup" ? ["in_progress", "completed"] : ["completed"];
      if (!allowedStatuses.includes(row.status)) {
        throw new ApiError(
          409,
          type === "pickup"
            ? "L'état des lieux de départ se saisit au démarrage de la location."
            : "L'état des lieux de retour se saisit à la clôture de la location.",
        );
      }

      const inspection = validateInspection(req.body ?? {}, type);
      const saved = await db.transaction((tx) =>
        upsertInspection(tx, {
          row,
          type,
          inspection,
          actorId: req.user.id,
        }),
      );
      res.json({ inspection: toInspection(saved) });
    }),
  );

  // GET /api/reservations/:id/paiements — payments + balance due.
  router.get(
    "/:id/paiements",
    asyncHandler(async (req, res) => {
      const { row } = await loadReservationForActor(db, req, req.params.id);
      const reservation = await loadReservationObject(db, row.id);
      res.json({
        payments: reservation.payments,
        payment_status: reservation.payment_status,
        total_price: reservation.total_price,
        paid_total: reservation.paid_total,
        balance_due: reservation.balance_due,
      });
    }),
  );

  // POST /api/reservations/:id/paiements — record money received at
  // the agency. The reservation row is locked inside the
  // transaction, so two simultaneous recordings cannot both pass
  // the balance check and overpay. Overpayment is a 409 that names
  // the balance still due.
  router.post(
    "/:id/paiements",
    asyncHandler(async (req, res) => {
      await expireStaleHolds(db);
      const access = await loadReservationForActor(db, req, req.params.id);
      requireAgencyActor(access);
      const { row } = access;
      const values = validatePaymentBody(req.body ?? {});

      const payment = await db.transaction(async (tx) => {
        const locked = await tx.query(
          `select id, agency_id, status, total_price
           from reservations where id = $1 for update`,
          [row.id],
        );
        const current = locked.rows[0];
        if (!PAYABLE_STATUSES.includes(current.status)) {
          throw new ApiError(
            409,
            "Un paiement ne peut être enregistré que sur une réservation confirmée, en cours ou terminée.",
          );
        }

        const paid = await tx.query(
          `select coalesce(sum(amount), 0) as total
           from payments where reservation_id = $1 and status = 'paid'`,
          [row.id],
        );
        const totalCentimes = toCentimes(current.total_price);
        const paidCentimes = toCentimes(paid.rows[0].total);
        const balanceCentimes = totalCentimes - paidCentimes;
        if (values.amountCentimes > balanceCentimes) {
          throw new ApiError(
            409,
            balanceCentimes <= 0
              ? "Cette réservation est déjà entièrement payée."
              : `Le montant dépasse le solde restant (${fromCentimes(balanceCentimes)} MAD).`,
          );
        }

        const inserted = await tx.query(
          `insert into payments
             (agency_id, reservation_id, amount, method, status, paid_at)
           values ($1, $2, $3, $4, 'paid', $5)
           returning id, reservation_id, amount, method, status, paid_at,
                     created_at`,
          [
            current.agency_id,
            row.id,
            fromCentimes(values.amountCentimes),
            values.method,
            values.paidAt.toISOString(),
          ],
        );

        const newPaidCentimes = paidCentimes + values.amountCentimes;
        await tx.query(
          "update reservations set payment_status = $2 where id = $1",
          [row.id, paymentStatusFor(totalCentimes, newPaidCentimes)],
        );
        await auditPayment(tx, {
          row: current,
          actorId: req.user.id,
          paymentId: inserted.rows[0].id,
        });
        return inserted.rows[0];
      });

      const reservation = await loadReservationObject(db, row.id);
      res.status(201).json({
        payment: toPayment(payment),
        payments: reservation.payments,
        payment_status: reservation.payment_status,
        total_price: reservation.total_price,
        paid_total: reservation.paid_total,
        balance_due: reservation.balance_due,
      });
    }),
  );

  return router;
}
