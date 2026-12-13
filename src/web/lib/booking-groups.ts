import type { BookingDto } from "@shared/types";

export type BookingGroup = "upcoming" | "past" | "cancelled";

export const GROUP_LABEL: Record<BookingGroup, string> = { upcoming: "Upcoming", past: "Past", cancelled: "Cancelled" };

/** A booking is upcoming until its event starts; cancelled ones are kept apart whatever the event's date. */
export function groupOf(b: BookingDto): BookingGroup {
  if (b.status === "cancelled") return "cancelled";
  return b.event.started ? "past" : "upcoming";
}

export function groupBookings(bookings: BookingDto[]): Record<BookingGroup, BookingDto[]> {
  const groups: Record<BookingGroup, BookingDto[]> = { upcoming: [], past: [], cancelled: [] };
  for (const b of bookings) groups[groupOf(b)].push(b);
  // Soonest event first for what's coming; most recent first for what's behind you.
  groups.upcoming.sort((a, b) => Date.parse(a.event.startsAt) - Date.parse(b.event.startsAt));
  groups.past.sort((a, b) => Date.parse(b.event.startsAt) - Date.parse(a.event.startsAt));
  groups.cancelled.sort((a, b) => Date.parse(b.bookedAt) - Date.parse(a.bookedAt));
  return groups;
}
