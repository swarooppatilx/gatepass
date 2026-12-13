import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { api, createEvent, signUp } from "./helpers";

const book = (cookie: string, eventId: string, tickets: unknown, key: string = crypto.randomUUID()) =>
  api(`/api/events/${eventId}/book`, { method: "POST", cookie, body: { tickets }, headers: { "idempotency-key": key } });

const seats = async (eventId: string) =>
  (await env.DB.prepare("SELECT available_seats AS n FROM events WHERE id = ?").bind(eventId).first<{ n: number }>())!.n;
const count = async (table: string) => (await env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<{ n: number }>())!.n;

async function setup(totalSeats = 10, overrides = {}) {
  const admin = await signUp("admin");
  const user = await signUp();
  const event = await createEvent(admin.cookie, { totalSeats, pricePaise: 25_000, ...overrides });
  return { admin, user, event };
}

describe("booking", () => {
  it("books tickets: deducts inventory once, snapshots price, issues one ticket per seat", async () => {
    const { user, event } = await setup();
    const res = await book(user.cookie, event.id, 3);
    expect(res.status).toBe(201);
    expect(res.json.booking).toMatchObject({
      eventId: event.id,
      quantity: 3,
      unitPricePaise: 25_000,
      totalPricePaise: 75_000,
      status: "confirmed",
    });
    expect(res.json.booking.tickets).toHaveLength(3);
    expect(await seats(event.id)).toBe(7);
    expect(await count("tickets")).toBe(3);
  });

  it("requires authentication and an idempotency key", async () => {
    const { user, event } = await setup();
    expect(
      (await api(`/api/events/${event.id}/book`, { method: "POST", body: { tickets: 1 }, headers: { "idempotency-key": "k" } })).status,
    ).toBe(401);
    const noKey = await api(`/api/events/${event.id}/book`, { method: "POST", cookie: user.cookie, body: { tickets: 1 } });
    expect(noKey.status).toBe(400);
    expect(noKey.json.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");
  });

  it.each([[0], [-1], [1.5], ["2"], [null], [11]])("rejects invalid ticket count %j without changing seats", async (tickets) => {
    const { user, event } = await setup();
    const res = await book(user.cookie, event.id, tickets);
    expect(res.status).toBe(400);
    expect(await seats(event.id)).toBe(10);
    expect(await count("bookings")).toBe(0);
  });

  it("rejects more tickets than available and leaves no trace", async () => {
    const { user, event } = await setup(2);
    const res = await book(user.cookie, event.id, 3);
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe("INSUFFICIENT_SEATS");
    expect(await seats(event.id)).toBe(2);
    expect(await count("bookings")).toBe(0);
    expect(await count("tickets")).toBe(0);
  });

  it("rejects a missing event with 404", async () => {
    const { user } = await setup();
    expect((await book(user.cookie, "nope", 1)).status).toBe(404);
  });

  it("rejects booking an event that has started", async () => {
    const { user, event } = await setup();
    await env.DB.prepare("UPDATE events SET starts_at = ? WHERE id = ?")
      .bind(Date.now() - 1000, event.id)
      .run();
    const res = await book(user.cookie, event.id, 1);
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe("EVENT_STARTED");
    expect(await seats(event.id)).toBe(10);
  });

  it("keeps the price snapshot when the event price changes later", async () => {
    const { admin, user, event } = await setup();
    const booked = await book(user.cookie, event.id, 2);
    const current = (await api(`/api/events/${event.id}`)).json.event;
    await api(`/api/events/${event.id}`, {
      method: "PUT",
      cookie: admin.cookie,
      body: { ...current, startsAt: current.startsAt, pricePaise: 99_999 },
    });
    const mine = await api("/api/bookings/me", { cookie: user.cookie });
    expect(mine.json.bookings.find((b: { id: string }) => b.id === booked.json.booking.id)).toMatchObject({
      unitPricePaise: 25_000,
      totalPricePaise: 50_000,
    });
  });

  it("is idempotent: a retry returns the same booking and deducts once", async () => {
    const { user, event } = await setup();
    const first = await book(user.cookie, event.id, 2, "retry-key-1");
    const retry = await book(user.cookie, event.id, 2, "retry-key-1");
    expect(retry.status).toBe(200);
    expect(retry.json.booking.id).toBe(first.json.booking.id);
    expect(await seats(event.id)).toBe(8);
    expect(await count("bookings")).toBe(1);
  });

  it("rejects reuse of a key with different parameters (409) and scopes keys per user", async () => {
    const { user, event } = await setup();
    const other = await signUp();
    await book(user.cookie, event.id, 2, "shared-key");
    const conflict = await book(user.cookie, event.id, 3, "shared-key");
    expect(conflict.status).toBe(409);
    expect(conflict.json.error.code).toBe("IDEMPOTENCY_KEY_REUSED");
    const otherUser = await book(other.cookie, event.id, 1, "shared-key");
    expect(otherUser.status).toBe(201);
    expect(await seats(event.id)).toBe(7);
  });

  it("rolls the whole booking back when ticket issuance fails mid-batch", async () => {
    const { user, event } = await setup();
    const { bookTickets } = await import("../src/worker/services/bookings");
    // Force a unique-constraint violation on the second ticket: both get the same credential.
    const dup = async () => ({ credential: "TKT1.same.same", hash: "same-hash" });
    await expect(
      bookTickets(env, { userId: user.id, eventId: event.id, quantity: 2, idempotencyKey: "k", issueCredential: dup }),
    ).rejects.toThrow();
    expect(await seats(event.id)).toBe(10);
    expect(await count("bookings")).toBe(0);
    expect(await count("tickets")).toBe(0);
  });
});

describe("booking concurrency", () => {
  it("two users competing for the last seat: exactly one wins, seats never negative", async () => {
    const { event } = await setup(1);
    const [a, b] = [await signUp(), await signUp()];
    const results = await Promise.all([book(a.cookie, event.id, 1), book(b.cookie, event.id, 1)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await seats(event.id)).toBe(0);
    expect(await count("bookings")).toBe(1);
    expect(await count("tickets")).toBe(1);
  });

  it("many simultaneous bookings never oversell: confirmed tickets == seats consumed", async () => {
    const { event } = await setup(5);
    const users = await Promise.all(Array.from({ length: 8 }, () => signUp()));
    const results = await Promise.all(users.map((u) => book(u.cookie, event.id, 2)));
    const ok = results.filter((r) => r.status === 201).length;
    expect(ok).toBe(2); // 5 seats, 2 per booking
    expect(results.filter((r) => r.status === 409)).toHaveLength(6);
    expect(await seats(event.id)).toBe(1);
    expect(await count("tickets")).toBe(4);
  });

  it("concurrent retries with one idempotency key create exactly one booking", async () => {
    const { user, event } = await setup();
    const results = await Promise.all(Array.from({ length: 4 }, () => book(user.cookie, event.id, 2, "same-key")));
    expect(results.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    expect(new Set(results.map((r) => r.json.booking.id)).size).toBe(1);
    expect(await seats(event.id)).toBe(8);
    expect(await count("bookings")).toBe(1);
  });
});

describe("cancellation", () => {
  it("cancels own booking, restores inventory once, cancels tickets", async () => {
    const { user, event } = await setup();
    const { json } = await book(user.cookie, event.id, 3);
    const res = await api(`/api/bookings/${json.booking.id}/cancel`, { method: "POST", cookie: user.cookie });
    expect(res.status).toBe(200);
    expect(res.json.booking).toMatchObject({ status: "cancelled" });
    expect(await seats(event.id)).toBe(10);
    const statuses = await env.DB.prepare("SELECT DISTINCT status FROM tickets").all();
    expect(statuses.results).toEqual([{ status: "cancelled" }]);
  });

  it("cannot cancel twice and does not restore inventory twice", async () => {
    const { user, event } = await setup();
    const { json } = await book(user.cookie, event.id, 3);
    await api(`/api/bookings/${json.booking.id}/cancel`, { method: "POST", cookie: user.cookie });
    const again = await api(`/api/bookings/${json.booking.id}/cancel`, { method: "POST", cookie: user.cookie });
    expect(again.status).toBe(409);
    expect(again.json.error.code).toBe("BOOKING_ALREADY_CANCELLED");
    expect(await seats(event.id)).toBe(10);
  });

  it("simultaneous cancellations restore inventory exactly once", async () => {
    const { user, event } = await setup();
    const { json } = await book(user.cookie, event.id, 4);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => api(`/api/bookings/${json.booking.id}/cancel`, { method: "POST", cookie: user.cookie })),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(4);
    expect(await seats(event.id)).toBe(10);
  });

  it("only the owner can cancel (other users get 404, no information leak)", async () => {
    const { user, event } = await setup();
    const stranger = await signUp();
    const { json } = await book(user.cookie, event.id, 2);
    expect((await api(`/api/bookings/${json.booking.id}/cancel`, { method: "POST", cookie: stranger.cookie })).status).toBe(404);
    expect((await api(`/api/bookings/${json.booking.id}/cancel`, { method: "POST" })).status).toBe(401);
    expect(await seats(event.id)).toBe(8);
  });

  it("an admin cannot cancel someone else's booking either (owner-only rule)", async () => {
    const { admin, user, event } = await setup();
    const { json } = await book(user.cookie, event.id, 1);
    expect((await api(`/api/bookings/${json.booking.id}/cancel`, { method: "POST", cookie: admin.cookie })).status).toBe(404);
  });

  it("cannot cancel once the event has started", async () => {
    const { user, event } = await setup();
    const { json } = await book(user.cookie, event.id, 2);
    await env.DB.prepare("UPDATE events SET starts_at = ? WHERE id = ?")
      .bind(Date.now() - 1000, event.id)
      .run();
    const res = await api(`/api/bookings/${json.booking.id}/cancel`, { method: "POST", cookie: user.cookie });
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe("EVENT_STARTED");
    expect(await seats(event.id)).toBe(8);
  });

  it("a freed seat can be booked again", async () => {
    const { user, event } = await setup(1);
    const other = await signUp();
    const first = await book(user.cookie, event.id, 1);
    expect((await book(other.cookie, event.id, 1)).status).toBe(409);
    await api(`/api/bookings/${first.json.booking.id}/cancel`, { method: "POST", cookie: user.cookie });
    expect((await book(other.cookie, event.id, 1)).status).toBe(201);
  });
});

describe("booking history & access control", () => {
  it("lists only the caller's bookings, newest first, with tickets", async () => {
    const { user, event } = await setup();
    const other = await signUp();
    await book(user.cookie, event.id, 1);
    await book(user.cookie, event.id, 2);
    await book(other.cookie, event.id, 1);
    const mine = await api("/api/bookings/me", { cookie: user.cookie });
    expect(mine.status).toBe(200);
    expect(mine.json.bookings).toHaveLength(2);
    expect(mine.json.bookings[0].quantity).toBe(2);
    expect(mine.json.bookings[0].event).toMatchObject({ id: event.id });
    expect((await api("/api/bookings/me")).status).toBe(401);
  });

  it("does not expose ticket credentials of other users' bookings", async () => {
    const { user, event } = await setup();
    const stranger = await signUp();
    const { json } = await book(user.cookie, event.id, 1);
    expect((await api(`/api/bookings/${json.booking.id}`, { cookie: stranger.cookie })).status).toBe(404);
    const own = await api(`/api/bookings/${json.booking.id}`, { cookie: user.cookie });
    expect(own.status).toBe(200);
    expect(own.json.booking.tickets[0].credential).toMatch(/^TKT1\./);
  });

  it("blocks deleting an event that has bookings", async () => {
    const { admin, user, event } = await setup();
    await book(user.cookie, event.id, 1);
    const res = await api(`/api/events/${event.id}`, { method: "DELETE", cookie: admin.cookie });
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe("EVENT_HAS_BOOKINGS");
  });
});
