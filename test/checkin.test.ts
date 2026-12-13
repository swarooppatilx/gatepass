import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { HOUR, api, createEvent, signUp } from "./helpers";

async function setup(tickets = 2) {
  const admin = await signUp("admin");
  const staff = await signUp("staff");
  const user = await signUp();
  const event = await createEvent(admin.cookie, { totalSeats: 20 });
  const booked = await api(`/api/events/${event.id}/book`, {
    method: "POST",
    cookie: user.cookie,
    body: { tickets },
    headers: { "idempotency-key": crypto.randomUUID() },
  });
  const booking = booked.json.booking as { id: string; tickets: { id: string; credential: string }[] };
  return { admin, staff, user, event, booking, credential: booking.tickets[0]!.credential };
}

const checkIn = (cookie: string | undefined, credential: string, eventId: string) =>
  api("/api/check-in", { method: "POST", cookie, body: { credential, eventId } });

describe("digital tickets", () => {
  it("issues one distinct, unguessable credential per seat and stores only hashes", async () => {
    const { booking } = await setup(3);
    const creds = booking.tickets.map((t) => t.credential);
    expect(new Set(creds).size).toBe(3);
    for (const c of creds) expect(c).toMatch(/^TKT1\.[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/);
    const rows = await env.DB.prepare("SELECT credential_hash FROM tickets").all<{ credential_hash: string }>();
    for (const r of rows.results) {
      expect(creds).not.toContain(r.credential_hash);
      expect(r.credential_hash).toMatch(/^[0-9a-f]{64}$/);
    }
    const dump = JSON.stringify((await env.DB.prepare("SELECT * FROM tickets").all()).results);
    for (const c of creds) expect(dump).not.toContain(c);
  });

  it("derives the same credential every time (owner can re-open the QR)", async () => {
    const { user, booking } = await setup(1);
    const again = await api(`/api/bookings/${booking.id}`, { cookie: user.cookie });
    expect(again.json.booking.tickets[0].credential).toBe(booking.tickets[0]!.credential);
  });
});

describe("check-in", () => {
  it("admits a valid ticket once, then reports already checked in", async () => {
    const { staff, event, credential } = await setup();
    const ok = await checkIn(staff.cookie, credential, event.id);
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ outcome: "valid", ticket: { checkedInAt: expect.any(String), event: { id: event.id } } });
    const again = await checkIn(staff.cookie, credential, event.id);
    expect(again.status).toBe(409);
    expect(again.json.error.code).toBe("ALREADY_CHECKED_IN");
    const rows = await env.DB.prepare("SELECT count(*) AS n FROM check_ins").first<{ n: number }>();
    expect(rows!.n).toBe(1);
  });

  it("lets admins check in too, but not regular users or anonymous callers", async () => {
    const { admin, user, event, credential } = await setup();
    expect((await checkIn(undefined, credential, event.id)).status).toBe(401);
    expect((await checkIn(user.cookie, credential, event.id)).status).toBe(403);
    expect((await checkIn(admin.cookie, credential, event.id)).status).toBe(200);
  });

  it("rejects malformed, tampered and unknown credentials as INVALID_TICKET", async () => {
    const { staff, event, credential } = await setup();
    const tampered = credential.slice(0, -2) + (credential.endsWith("AA") ? "BB" : "AA");
    const unknown = `TKT1.${crypto.randomUUID()}.${"A".repeat(43)}`;
    for (const bad of ["garbage-credential-value", tampered, unknown]) {
      const res = await checkIn(staff.cookie, bad, event.id);
      expect(res.status).toBe(404);
      expect(res.json.error.code).toBe("INVALID_TICKET");
    }
    expect((await env.DB.prepare("SELECT count(*) AS n FROM check_ins").first<{ n: number }>())!.n).toBe(0);
  });

  it("refuses cancelled tickets", async () => {
    const { staff, user, event, booking, credential } = await setup();
    await api(`/api/bookings/${booking.id}/cancel`, { method: "POST", cookie: user.cookie });
    const res = await checkIn(staff.cookie, credential, event.id);
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe("TICKET_CANCELLED");
  });

  it("refuses a ticket scanned at the wrong event without redeeming it", async () => {
    const { admin, staff, event, credential } = await setup();
    const other = await createEvent(admin.cookie);
    const res = await checkIn(staff.cookie, credential, other.id);
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe("WRONG_EVENT");
    expect((await checkIn(staff.cookie, credential, event.id)).status).toBe(200);
  });

  it("closes admission 24h after the event started", async () => {
    const { staff, event, credential } = await setup();
    await env.DB.prepare("UPDATE events SET starts_at = ? WHERE id = ?")
      .bind(Date.now() - 25 * HOUR, event.id)
      .run();
    const res = await checkIn(staff.cookie, credential, event.id);
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe("ADMISSION_CLOSED");
  });

  it("concurrent scans of one QR admit exactly once", async () => {
    const { staff, event, credential } = await setup();
    const results = await Promise.all(Array.from({ length: 6 }, () => checkIn(staff.cookie, credential, event.id)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.json.error?.code === "ALREADY_CHECKED_IN")).toHaveLength(5);
    expect((await env.DB.prepare("SELECT count(*) AS n FROM check_ins").first<{ n: number }>())!.n).toBe(1);
  });

  it("cancellation racing a scan never yields both a refund and an admission", async () => {
    const { staff, user, event, booking, credential } = await setup(1);
    const [cancel, scan] = await Promise.all([
      api(`/api/bookings/${booking.id}/cancel`, { method: "POST", cookie: user.cookie }),
      checkIn(staff.cookie, credential, event.id),
    ]);
    expect([cancel.status === 200, scan.status === 200].filter(Boolean)).toHaveLength(1);
    const seats = (await env.DB.prepare("SELECT available_seats AS n FROM events WHERE id = ?").bind(event.id).first<{ n: number }>())!.n;
    expect(seats).toBe(cancel.status === 200 ? 20 : 19);
  });

  it("blocks cancelling a booking once a ticket has been used", async () => {
    const { staff, user, event, booking, credential } = await setup();
    await checkIn(staff.cookie, credential, event.id);
    const res = await api(`/api/bookings/${booking.id}/cancel`, { method: "POST", cookie: user.cookie });
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe("BOOKING_CHECKED_IN");
  });

  it("verify reports ticket state without redeeming it", async () => {
    const { staff, user, event, credential } = await setup();
    const res = await api("/api/tickets/verify", { method: "POST", cookie: staff.cookie, body: { credential, eventId: event.id } });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ outcome: "valid" });
    expect(
      (await api("/api/tickets/verify", { method: "POST", cookie: user.cookie, body: { credential, eventId: event.id } })).status,
    ).toBe(403);
    expect((await checkIn(staff.cookie, credential, event.id)).status).toBe(200);
  });
});

describe("admin visibility", () => {
  it("shows bookings, attendees and performance for an event (admin only)", async () => {
    const { admin, staff, user, event, credential } = await setup(2);
    await checkIn(staff.cookie, credential, event.id);
    const res = await api(`/api/admin/events/${event.id}/overview`, { cookie: admin.cookie });
    expect(res.status).toBe(200);
    expect(res.json.stats).toMatchObject({ bookings: 1, ticketsSold: 2, checkedIn: 1, revenuePaise: 100_000, availableSeats: 18 });
    expect(res.json.bookings[0]).toMatchObject({ user: { email: user.email }, quantity: 2 });
    const att = await api(`/api/admin/events/${event.id}/tickets`, { cookie: admin.cookie });
    expect(att.json.tickets).toHaveLength(2);
    expect(att.json.tickets.map((t: { status: string }) => t.status).sort()).toEqual(["checked_in", "issued"]);
    expect(att.json.tickets[0]).not.toHaveProperty("credential");
    expect((await api(`/api/admin/events/${event.id}/overview`, { cookie: user.cookie })).status).toBe(403);
    expect((await api(`/api/admin/events/${event.id}/overview`, { cookie: staff.cookie })).status).toBe(403);
  });
});

describe("gate and admin event lists", () => {
  it("staff see events whose admission window is open, including ones that already started", async () => {
    const { admin, staff, user } = await setup(1);
    const live = await createEvent(admin.cookie, { code: "LIVE-NOW" });
    const over = await createEvent(admin.cookie, { code: "LONG-OVER" });
    await env.DB.prepare("UPDATE events SET starts_at = ? WHERE id = ?")
      .bind(Date.now() - 2 * HOUR, live.id)
      .run();
    await env.DB.prepare("UPDATE events SET starts_at = ? WHERE id = ?")
      .bind(Date.now() - 30 * HOUR, over.id)
      .run();
    const res = await api("/api/check-in/events", { cookie: staff.cookie });
    expect(res.status).toBe(200);
    const codes = res.json.events.map((e: { code: string }) => e.code);
    expect(codes).toContain("LIVE-NOW");
    expect(codes).not.toContain("LONG-OVER");
    expect((await api("/api/check-in/events", { cookie: user.cookie })).status).toBe(403);
  });

  it("admins can list every event, past ones included; others cannot", async () => {
    const { admin, staff } = await setup(1);
    const old = await createEvent(admin.cookie, { code: "OLD-ONE" });
    await env.DB.prepare("UPDATE events SET starts_at = ? WHERE id = ?")
      .bind(Date.now() - 90 * HOUR, old.id)
      .run();
    const res = await api("/api/admin/events", { cookie: admin.cookie });
    expect(res.json.events.map((e: { code: string }) => e.code)).toContain("OLD-ONE");
    expect((await api("/api/admin/events", { cookie: staff.cookie })).status).toBe(403);
  });
});
