import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { HOUR, api, createEvent, eventBody, signUp } from "./helpers";

async function insertPastEvent(code = "PAST-1") {
  await env.DB.prepare(
    `INSERT INTO events (id, code, name, venue, category, starts_at, price_paise, total_seats, available_seats, created_at)
     VALUES (?, ?, 'Old Show', 'Old Hall', 'theatre', ?, 100, 10, 10, ?)`,
  )
    .bind(crypto.randomUUID(), code, Date.now() - 24 * HOUR, Date.now())
    .run();
}

describe("event management", () => {
  it("lets an admin create an event with a seat inventory", async () => {
    const admin = await signUp("admin");
    const res = await api("/api/events", { method: "POST", cookie: admin.cookie, body: eventBody({ code: "rock-night", totalSeats: 40 }) });
    expect(res.status).toBe(201);
    expect(res.json.event).toMatchObject({ code: "ROCK-NIGHT", totalSeats: 40, availableSeats: 40, soldOut: false });
  });

  it("rejects event creation for anonymous users (401) and regular users (403)", async () => {
    expect((await api("/api/events", { method: "POST", body: eventBody() })).status).toBe(401);
    const user = await signUp();
    expect((await api("/api/events", { method: "POST", cookie: user.cookie, body: eventBody() })).status).toBe(403);
  });

  it("rejects a duplicate event code with 409", async () => {
    const admin = await signUp("admin");
    await createEvent(admin.cookie, { code: "DUP-1" });
    const res = await api("/api/events", { method: "POST", cookie: admin.cookie, body: eventBody({ code: "dup-1" }) });
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe("EVENT_CODE_TAKEN");
  });

  it.each([
    ["zero seats", { totalSeats: 0 }],
    ["fractional seats", { totalSeats: 1.5 }],
    ["negative price", { pricePaise: -1 }],
    ["past start", { startsAt: new Date(Date.now() - HOUR).toISOString() }],
    ["unknown category", { category: "rave" }],
    ["short name", { name: "x" }],
  ])("validates input: %s", async (_label, override) => {
    const admin = await signUp("admin");
    const res = await api("/api/events", { method: "POST", cookie: admin.cookie, body: eventBody(override) });
    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("VALIDATION_ERROR");
  });

  it("updates an event but never touches seat counts; rejects a code owned by another event", async () => {
    const admin = await signUp("admin");
    const a = await createEvent(admin.cookie, { code: "A-1", totalSeats: 30 });
    await createEvent(admin.cookie, { code: "B-1" });
    const ok = await api(`/api/events/${a.id}`, {
      method: "PUT",
      cookie: admin.cookie,
      body: eventBody({ code: "A-1", name: "Renamed", totalSeats: 999 }),
    });
    expect(ok.status).toBe(200);
    expect(ok.json.event).toMatchObject({ name: "Renamed", totalSeats: 30, availableSeats: 30 });
    const clash = await api(`/api/events/${a.id}`, { method: "PUT", cookie: admin.cookie, body: eventBody({ code: "B-1" }) });
    expect(clash.status).toBe(409);
    expect((await api(`/api/events/${a.id}`, { method: "PUT", body: eventBody() })).status).toBe(401);
    const user = await signUp();
    expect((await api(`/api/events/${a.id}`, { method: "PUT", cookie: user.cookie, body: eventBody() })).status).toBe(403);
    expect((await api(`/api/events/missing`, { method: "PUT", cookie: admin.cookie, body: eventBody() })).status).toBe(404);
  });

  it("deletes an event; non-admins cannot", async () => {
    const admin = await signUp("admin");
    const user = await signUp();
    const e = await createEvent(admin.cookie);
    expect((await api(`/api/events/${e.id}`, { method: "DELETE", cookie: user.cookie })).status).toBe(403);
    expect((await api(`/api/events/${e.id}`, { method: "DELETE", cookie: admin.cookie })).status).toBe(204);
    expect((await api(`/api/events/${e.id}`)).status).toBe(404);
  });

  it("adds seats to both total and available inventory (admin only, positive integers only)", async () => {
    const admin = await signUp("admin");
    const e = await createEvent(admin.cookie, { totalSeats: 10 });
    const res = await api(`/api/events/${e.id}/add-seats`, { method: "POST", cookie: admin.cookie, body: { seats: 50 } });
    expect(res.status).toBe(200);
    expect(res.json.event).toMatchObject({ totalSeats: 60, availableSeats: 60 });
    for (const seats of [0, -5, 2.5]) {
      expect((await api(`/api/events/${e.id}/add-seats`, { method: "POST", cookie: admin.cookie, body: { seats } })).status).toBe(400);
    }
    const user = await signUp();
    expect((await api(`/api/events/${e.id}/add-seats`, { method: "POST", cookie: user.cookie, body: { seats: 5 } })).status).toBe(403);
  });
});

describe("event discovery", () => {
  it("lists only upcoming events, soonest first, publicly", async () => {
    const admin = await signUp("admin");
    await insertPastEvent();
    await createEvent(admin.cookie, { code: "LATER", startsAt: new Date(Date.now() + 96 * HOUR).toISOString() });
    await createEvent(admin.cookie, { code: "SOON", startsAt: new Date(Date.now() + 24 * HOUR).toISOString() });
    const res = await api("/api/events");
    expect(res.status).toBe(200);
    expect(res.json.events.map((e: { code: string }) => e.code)).toEqual(["SOON", "LATER"]);
    expect(res.json.total).toBe(2);
  });

  it("searches by name and venue (case-insensitive), and treats LIKE wildcards literally", async () => {
    const admin = await signUp("admin");
    await createEvent(admin.cookie, { code: "N1", name: "Jazz Under The Stars", venue: "Lalbagh Gardens" });
    await createEvent(admin.cookie, { code: "N2", name: "Tech Summit", venue: "Convention Centre" });
    const byName = await api("/api/events/search?q=jazz");
    expect(byName.json.events.map((e: { code: string }) => e.code)).toEqual(["N1"]);
    const byVenue = await api("/api/events/search?q=convention");
    expect(byVenue.json.events.map((e: { code: string }) => e.code)).toEqual(["N2"]);
    expect((await api("/api/events/search?q=%25")).json.events).toHaveLength(0);
  });

  it("filters by category, date range and price range", async () => {
    const admin = await signUp("admin");
    const d = (h: number) => new Date(Date.now() + h * HOUR).toISOString();
    await createEvent(admin.cookie, { code: "C1", category: "sports", startsAt: d(24), pricePaise: 10_000 });
    await createEvent(admin.cookie, { code: "C2", category: "concert", startsAt: d(72), pricePaise: 90_000 });
    await createEvent(admin.cookie, { code: "C3", category: "concert", startsAt: d(120), pricePaise: 200_000 });
    const codes = async (qs: string) => (await api(`/api/events/search?${qs}`)).json.events.map((e: { code: string }) => e.code);
    expect(await codes("category=concert")).toEqual(["C2", "C3"]);
    expect(await codes(`from=${encodeURIComponent(d(48))}&to=${encodeURIComponent(d(100))}`)).toEqual(["C2"]);
    expect(await codes("minPrice=50000&maxPrice=150000")).toEqual(["C2"]);
    expect((await api("/api/events/search?minPrice=abc")).status).toBe(400);
  });

  it("paginates with a stable total", async () => {
    const admin = await signUp("admin");
    for (let i = 0; i < 5; i++)
      await createEvent(admin.cookie, { code: `P-${i}`, startsAt: new Date(Date.now() + (24 + i) * HOUR).toISOString() });
    const page2 = await api("/api/events?limit=2&page=2");
    expect(page2.json.events.map((e: { code: string }) => e.code)).toEqual(["P-2", "P-3"]);
    expect(page2.json).toMatchObject({ total: 5, page: 2, limit: 2 });
  });

  it("marks sold-out and started states in the event payload", async () => {
    const admin = await signUp("admin");
    const e = await createEvent(admin.cookie, { totalSeats: 1 });
    await env.DB.prepare("UPDATE events SET available_seats = 0 WHERE id = ?").bind(e.id).run();
    expect((await api(`/api/events/${e.id}`)).json.event).toMatchObject({ soldOut: true, started: false });
  });
});

describe("sorting, categories and timestamps", () => {
  it("sorts by price ascending or descending, defaulting to soonest first", async () => {
    const admin = await signUp("admin");
    const d = (h: number) => new Date(Date.now() + h * HOUR).toISOString();
    await createEvent(admin.cookie, { code: "S-MID", startsAt: d(24), pricePaise: 5000 });
    await createEvent(admin.cookie, { code: "S-LOW", startsAt: d(48), pricePaise: 1000 });
    await createEvent(admin.cookie, { code: "S-HIGH", startsAt: d(72), pricePaise: 9000 });
    const codes = async (qs = "") => (await api(`/api/events/search?${qs}`)).json.events.map((e: { code: string }) => e.code);
    expect(await codes()).toEqual(["S-MID", "S-LOW", "S-HIGH"]);
    expect(await codes("sort=price_asc")).toEqual(["S-LOW", "S-MID", "S-HIGH"]);
    expect(await codes("sort=price_desc")).toEqual(["S-HIGH", "S-MID", "S-LOW"]);
    expect((await api("/api/events/search?sort=random")).status).toBe(400);
  });

  it("supports an 'other' category", async () => {
    const admin = await signUp("admin");
    await createEvent(admin.cookie, { code: "OTH-1", category: "other" });
    expect((await api("/api/events/search?category=other")).json.events).toHaveLength(1);
  });

  it("records creation and last-update timestamps", async () => {
    const admin = await signUp("admin");
    const e = await createEvent(admin.cookie, { code: "TS-1" });
    const first = (await api(`/api/events/${e.id}`)).json.event;
    expect(first.updatedAt).toBe(first.createdAt);
    await new Promise((r) => setTimeout(r, 15));
    const upd = await api(`/api/events/${e.id}`, {
      method: "PUT",
      cookie: admin.cookie,
      body: eventBody({ code: "TS-1", name: "Renamed event" }),
    });
    expect(Date.parse(upd.json.event.updatedAt)).toBeGreaterThan(Date.parse(first.createdAt));
    expect(upd.json.event.createdAt).toBe(first.createdAt);
  });
});
