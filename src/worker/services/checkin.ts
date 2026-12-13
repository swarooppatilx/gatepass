import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { bookings, events, tickets, user } from "../db/schema";
import { AppError } from "../errors";
import { sha256Hex } from "./credentials";

/** Gates stay open until a day after the start time (events have no end time). */
export const ADMISSION_WINDOW_MS = 24 * 3_600_000;

const CREDENTIAL_FORMAT = /^TKT1\.[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/;
const invalid = () => new AppError(404, "INVALID_TICKET", "This is not a valid ticket");

async function findTicket(env: Env, credential: string) {
  if (!CREDENTIAL_FORMAT.test(credential)) throw invalid();
  const hash = await sha256Hex(credential);
  const [row] = await drizzle(env.DB)
    .select({ ticket: tickets, booking: bookings, event: events, holder: user.name })
    .from(tickets)
    .innerJoin(bookings, eq(bookings.id, tickets.bookingId))
    .innerJoin(events, eq(events.id, tickets.eventId))
    .innerJoin(user, eq(user.id, bookings.userId))
    .where(eq(tickets.credentialHash, hash));
  if (!row) throw invalid();
  return { ...row, hash };
}

type Found = Awaited<ReturnType<typeof findTicket>>;

const toResult = ({ ticket, event, holder }: Found) => ({
  outcome: "valid" as const,
  ticket: {
    id: ticket.id,
    shortCode: ticket.id.slice(0, 8).toUpperCase(),
    holder,
    bookingId: ticket.bookingId,
    event: { id: event.id, name: event.name, venue: event.venue, startsAt: new Date(event.startsAt).toISOString() },
    checkedInAt: ticket.checkedInAt ? new Date(ticket.checkedInAt).toISOString() : null,
  },
});

/** The reason a ticket can't be admitted right now, or null if it can. Shared by verify and check-in. */
function refusal({ ticket, booking, event }: Found, eventId: string, now: number): AppError | null {
  if (ticket.status === "cancelled" || booking.status === "cancelled")
    return new AppError(409, "TICKET_CANCELLED", "This ticket was cancelled");
  if (ticket.eventId !== eventId)
    return new AppError(409, "WRONG_EVENT", `This ticket is for "${event.name}"`, { event: { id: event.id, name: event.name } });
  if (ticket.status === "checked_in") {
    return new AppError(409, "ALREADY_CHECKED_IN", "This ticket has already been used", {
      checkedInAt: new Date(ticket.checkedInAt ?? 0).toISOString(),
    });
  }
  if (event.startsAt <= now - ADMISSION_WINDOW_MS) return new AppError(409, "ADMISSION_CLOSED", "Admission for this event has closed");
  return null;
}

export async function verifyTicket(env: Env, credential: string, eventId: string, now = Date.now()) {
  const found = await findTicket(env, credential);
  const problem = refusal(found, eventId, now);
  if (problem) throw problem;
  return toResult(found);
}

/** Redemption is a single conditional UPDATE: of any number of concurrent scans, exactly one changes a row. */
export async function checkInTicket(env: Env, credential: string, eventId: string, scannedBy: string, now = Date.now()) {
  const found = await findTicket(env, credential);
  const results = await env.DB.batch([
    env.DB.prepare(
      `UPDATE tickets SET status = 'checked_in', checked_in_at = ?3
       WHERE credential_hash = ?1 AND event_id = ?2 AND status = 'issued'
         AND EXISTS (SELECT 1 FROM bookings b WHERE b.id = tickets.booking_id AND b.status = 'confirmed')
         AND EXISTS (SELECT 1 FROM events e WHERE e.id = tickets.event_id AND e.starts_at > ?3 - ?4)`,
    ).bind(found.hash, eventId, now, ADMISSION_WINDOW_MS),
    env.DB.prepare(
      `INSERT INTO check_ins (id, ticket_id, event_id, scanned_by, scanned_at)
       SELECT ?1, id, event_id, ?2, ?3 FROM tickets WHERE credential_hash = ?4 AND changes() = 1`,
    ).bind(crypto.randomUUID(), scannedBy, now, found.hash),
  ]);
  if (results[0]?.meta.changes === 1) {
    return toResult({ ...found, ticket: { ...found.ticket, status: "checked_in", checkedInAt: now } });
  }
  // Lost the race or never eligible: re-read for the true reason.
  const fresh = await findTicket(env, credential);
  throw refusal(fresh, eventId, now) ?? new AppError(409, "CHECK_IN_FAILED", "Could not check in this ticket");
}
