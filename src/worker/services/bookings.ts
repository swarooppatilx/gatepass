import { and, desc, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { BookingDto } from "../../shared/types";
import { bookings, events, tickets } from "../db/schema";
import { AppError } from "../errors";
import { isConstraintError } from "../validate";
import { type IssueCredential, defaultIssueCredential, deriveCredential, sha256Hex } from "./credentials";
import { toEventDto } from "./events";

/*
 * D1 offers atomic batch() (one implicit transaction) but no interactive BEGIN/COMMIT, so every multi-row
 * mutation below is one batch whose later statements are guarded by earlier ones:
 *   - `changes()` is the row count of the previous statement, so "did the seat deduction succeed?"
 *     is decided inside SQL, never in application code between round trips.
 *   - Any constraint error aborts and rolls back the whole batch.
 */

export type BookInput = {
  userId: string;
  eventId: string;
  quantity: number;
  idempotencyKey: string;
  issueCredential?: IssueCredential;
  now?: number;
};

export async function bookTickets(env: Env, input: BookInput) {
  const { userId, eventId, quantity, idempotencyKey } = input;
  const now = input.now ?? Date.now();
  const issue = input.issueCredential ?? defaultIssueCredential(env);
  const requestHash = await sha256Hex(`${eventId}:${quantity}`);

  const replay = await findIdempotent(env, userId, idempotencyKey, requestHash);
  if (replay) return { bookingId: replay, created: false };

  const bookingId = crypto.randomUUID();
  const ticketIds = Array.from({ length: quantity }, () => crypto.randomUUID());
  const hashes = await Promise.all(ticketIds.map(async (id) => (await issue(id)).hash));

  const statements = [
    env.DB.prepare(
      "UPDATE events SET available_seats = available_seats - ?1 WHERE id = ?2 AND available_seats >= ?1 AND starts_at > ?3",
    ).bind(quantity, eventId, now),
    // Price is read inside the same batch so the snapshot always matches the seats that were just sold.
    env.DB.prepare(
      `INSERT INTO bookings (id, user_id, event_id, quantity, unit_price_paise, total_price_paise, status, idempotency_key, request_hash, booked_at)
       SELECT ?1, ?2, id, ?3, price_paise, price_paise * ?3, 'confirmed', ?4, ?5, ?6 FROM events WHERE id = ?7 AND changes() = 1`,
    ).bind(bookingId, userId, quantity, idempotencyKey, requestHash, now, eventId),
    ...ticketIds.map((id, i) =>
      env.DB.prepare(
        `INSERT INTO tickets (id, booking_id, event_id, credential_hash, status, created_at)
         SELECT ?1, ?2, ?3, ?4, 'issued', ?5 WHERE EXISTS (SELECT 1 FROM bookings WHERE id = ?2)`,
      ).bind(id, bookingId, eventId, hashes[i], now),
    ),
  ];

  let deducted: number;
  try {
    deducted = (await env.DB.batch(statements))[0]?.meta.changes ?? 0;
  } catch (err) {
    // Lost a race against a concurrent request with the same key: the batch rolled back, so return theirs.
    if (isConstraintError(err, "bookings.user_id, bookings.idempotency_key")) {
      const winner = await findIdempotent(env, userId, idempotencyKey, requestHash);
      if (winner) return { bookingId: winner, created: false };
    }
    throw err;
  }
  if (deducted === 1) return { bookingId, created: true };
  throw await explainBookingFailure(env, eventId, quantity, now);
}

async function findIdempotent(env: Env, userId: string, key: string, requestHash: string) {
  const [row] = await drizzle(env.DB)
    .select({ id: bookings.id, requestHash: bookings.requestHash })
    .from(bookings)
    .where(and(eq(bookings.userId, userId), eq(bookings.idempotencyKey, key)));
  if (!row) return null;
  if (row.requestHash !== requestHash) {
    throw new AppError(409, "IDEMPOTENCY_KEY_REUSED", "This Idempotency-Key was already used for a different request");
  }
  return row.id;
}

async function explainBookingFailure(env: Env, eventId: string, quantity: number, now: number) {
  const [event] = await drizzle(env.DB).select().from(events).where(eq(events.id, eventId));
  if (!event) return new AppError(404, "EVENT_NOT_FOUND", "Event not found");
  if (event.startsAt <= now) return new AppError(409, "EVENT_STARTED", "This event has already started");
  return new AppError(409, "INSUFFICIENT_SEATS", `Only ${event.availableSeats} seat(s) left, you requested ${quantity}`, {
    available: event.availableSeats,
  });
}

export async function cancelBooking(env: Env, userId: string, bookingId: string, now = Date.now()) {
  const results = await env.DB.batch([
    env.DB.prepare(
      `UPDATE bookings SET status = 'cancelled', cancelled_at = ?3
       WHERE id = ?1 AND user_id = ?2 AND status = 'confirmed'
         AND EXISTS (SELECT 1 FROM events e WHERE e.id = bookings.event_id AND e.starts_at > ?3)
         AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.booking_id = bookings.id AND t.status = 'checked_in')`,
    ).bind(bookingId, userId, now),
    // Runs only if the statement above flipped the booking: restores inventory exactly once.
    env.DB.prepare(
      `UPDATE events SET available_seats = available_seats + (SELECT quantity FROM bookings WHERE id = ?1)
       WHERE id = (SELECT event_id FROM bookings WHERE id = ?1) AND changes() = 1`,
    ).bind(bookingId),
    env.DB.prepare(
      `UPDATE tickets SET status = 'cancelled'
       WHERE booking_id = ?1 AND status = 'issued' AND EXISTS (SELECT 1 FROM bookings WHERE id = ?1 AND status = 'cancelled')`,
    ).bind(bookingId),
  ]);
  if (results[0]?.meta.changes === 1) return;

  // Ownership is part of the UPDATE's WHERE, so another user's booking is indistinguishable from a missing one.
  const [row] = await drizzle(env.DB)
    .select({ status: bookings.status, startsAt: events.startsAt })
    .from(bookings)
    .innerJoin(events, eq(events.id, bookings.eventId))
    .where(and(eq(bookings.id, bookingId), eq(bookings.userId, userId)));
  if (!row) throw new AppError(404, "BOOKING_NOT_FOUND", "Booking not found");
  if (row.status === "cancelled") throw new AppError(409, "BOOKING_ALREADY_CANCELLED", "This booking is already cancelled");
  if (row.startsAt <= now) throw new AppError(409, "EVENT_STARTED", "Bookings can't be cancelled after the event has started");
  throw new AppError(409, "BOOKING_CHECKED_IN", "Tickets from this booking were already used");
}

export async function listBookings(env: Env, userId: string, opts: { bookingId?: string; limit?: number } = {}): Promise<BookingDto[]> {
  const db = drizzle(env.DB);
  const rows = await db
    .select({ booking: bookings, event: events })
    .from(bookings)
    .innerJoin(events, eq(events.id, bookings.eventId))
    .where(and(eq(bookings.userId, userId), opts.bookingId ? eq(bookings.id, opts.bookingId) : undefined))
    .orderBy(desc(bookings.bookedAt), desc(bookings.id))
    .limit(opts.limit ?? 50);
  if (rows.length === 0) return [];
  const ticketRows = await db
    .select()
    .from(tickets)
    .where(
      inArray(
        tickets.bookingId,
        rows.map((r) => r.booking.id),
      ),
    );

  const credentials = new Map(await Promise.all(ticketRows.map(async (t) => [t.id, await deriveCredential(env, t.id)] as const)));
  return rows.map(({ booking: b, event }) => ({
    id: b.id,
    eventId: b.eventId,
    quantity: b.quantity,
    unitPricePaise: b.unitPricePaise,
    totalPricePaise: b.totalPricePaise,
    status: b.status,
    bookedAt: new Date(b.bookedAt).toISOString(),
    cancelledAt: b.cancelledAt ? new Date(b.cancelledAt).toISOString() : null,
    event: toEventDto(event),
    tickets: ticketRows
      .filter((t) => t.bookingId === b.id)
      .map((t) => ({
        id: t.id,
        status: t.status,
        checkedInAt: t.checkedInAt ? new Date(t.checkedInAt).toISOString() : null,
        credential: credentials.get(t.id) as string,
      })),
  }));
}

export async function getOwnBooking(env: Env, userId: string, bookingId: string) {
  const [booking] = await listBookings(env, userId, { bookingId, limit: 1 });
  if (!booking) throw new AppError(404, "BOOKING_NOT_FOUND", "Booking not found");
  return booking;
}
