import { and, asc, desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { bookings, tickets, user } from "../db/schema";
import { getEvent, toEventDto } from "./events";

export async function eventOverview(env: Env, eventId: string) {
  const event = await getEvent(env, eventId);
  const db = drizzle(env.DB);
  const [[sales], [admitted], rows] = await Promise.all([
    db
      .select({
        bookings: sql<number>`count(*)`,
        ticketsSold: sql<number>`coalesce(sum(${bookings.quantity}), 0)`,
        revenuePaise: sql<number>`coalesce(sum(${bookings.totalPricePaise}), 0)`,
      })
      .from(bookings)
      .where(and(eq(bookings.eventId, eventId), eq(bookings.status, "confirmed"))),
    db
      .select({ n: sql<number>`count(*)` })
      .from(tickets)
      .where(and(eq(tickets.eventId, eventId), eq(tickets.status, "checked_in"))),
    db
      .select({ booking: bookings, name: user.name, email: user.email, avatarSeed: user.avatarSeed })
      .from(bookings)
      .innerJoin(user, eq(user.id, bookings.userId))
      .where(eq(bookings.eventId, eventId))
      .orderBy(desc(bookings.bookedAt))
      .limit(200),
  ]);
  return {
    event: toEventDto(event),
    stats: {
      bookings: sales?.bookings ?? 0,
      ticketsSold: sales?.ticketsSold ?? 0,
      checkedIn: admitted?.n ?? 0,
      revenuePaise: sales?.revenuePaise ?? 0,
      totalSeats: event.totalSeats,
      availableSeats: event.availableSeats,
    },
    bookings: rows.map(({ booking: b, name, email, avatarSeed }) => ({
      id: b.id,
      user: { name, email, avatarSeed },
      quantity: b.quantity,
      totalPricePaise: b.totalPricePaise,
      status: b.status,
      bookedAt: new Date(b.bookedAt).toISOString(),
    })),
  };
}

/** Attendee list. Credentials are deliberately absent: admins can scan tickets but never read them. */
export async function eventTickets(env: Env, eventId: string) {
  await getEvent(env, eventId);
  const rows = await drizzle(env.DB)
    .select({ ticket: tickets, name: user.name, email: user.email, avatarSeed: user.avatarSeed })
    .from(tickets)
    .innerJoin(bookings, eq(bookings.id, tickets.bookingId))
    .innerJoin(user, eq(user.id, bookings.userId))
    .where(eq(tickets.eventId, eventId))
    .orderBy(asc(user.name), asc(tickets.id))
    .limit(1000);
  return rows.map(({ ticket: t, name, email, avatarSeed }) => ({
    id: t.id,
    shortCode: t.id.slice(0, 8).toUpperCase(),
    holder: { name, email, avatarSeed },
    bookingId: t.bookingId,
    status: t.status,
    checkedInAt: t.checkedInAt ? new Date(t.checkedInAt).toISOString() : null,
  }));
}
