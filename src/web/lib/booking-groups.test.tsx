import type { BookingDto } from "@shared/types";
import { describe, expect, it } from "vitest";
import { sampleEvent } from "@/test/render";
import { groupBookings, groupOf } from "./booking-groups";

const booking = (id: string, over: Partial<BookingDto> & { startsAt?: string; started?: boolean } = {}): BookingDto => {
  const { startsAt, started, ...rest } = over;
  return {
    id,
    eventId: "e",
    quantity: 1,
    unitPricePaise: 100,
    totalPricePaise: 100,
    status: "confirmed",
    bookedAt: "2026-12-01T00:00:00Z",
    cancelledAt: null,
    event: sampleEvent({ ...(startsAt ? { startsAt } : {}), ...(started !== undefined ? { started } : {}) }) as BookingDto["event"],
    tickets: [],
    ...rest,
  };
};

describe("booking groups", () => {
  it("files by status first, then by whether the event has started", () => {
    expect(groupOf(booking("a"))).toBe("upcoming");
    expect(groupOf(booking("b", { started: true }))).toBe("past");
    expect(groupOf(booking("c", { status: "cancelled" }))).toBe("cancelled");
    // A cancelled booking stays cancelled even after its event has started.
    expect(groupOf(booking("d", { status: "cancelled", started: true }))).toBe("cancelled");
  });

  it("orders upcoming soonest-first and past most-recent-first", () => {
    const g = groupBookings([
      booking("late", { startsAt: "2027-02-01T00:00:00Z" }),
      booking("soon", { startsAt: "2027-01-01T00:00:00Z" }),
      booking("old", { startsAt: "2026-01-01T00:00:00Z", started: true }),
      booking("newer", { startsAt: "2026-06-01T00:00:00Z", started: true }),
    ]);
    expect(g.upcoming.map((b) => b.id)).toEqual(["soon", "late"]);
    expect(g.past.map((b) => b.id)).toEqual(["newer", "old"]);
  });
});
