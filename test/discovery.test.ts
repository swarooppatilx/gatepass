import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { eventPath, eventSlug } from "../src/shared/slug";
import { HOUR, api, createEvent, eventBody, signUp } from "./helpers";

const soon = (h: number) => new Date(Date.now() + h * HOUR).toISOString();

describe("public event references", () => {
  it("resolves an event by slug, by bare id, and rejects unknown or malformed references", async () => {
    const admin = await signUp("admin");
    const ev = await createEvent(admin.cookie, { name: "Pune Tech Summit 2027", city: "Pune" });
    const bySlug = await api(`/api/events/${eventSlug(ev)}`);
    expect(bySlug.status).toBe(200);
    expect(bySlug.json.event.id).toBe(ev.id);
    expect((await api(`/api/events/${ev.id}`)).status).toBe(200);
    // The name part is cosmetic: only the short id identifies the event, so renamed events keep working.
    expect((await api(`/api/events/some-old-name-${ev.id.slice(0, 8)}`)).json.event.id).toBe(ev.id);
    expect((await api("/api/events/some-name-00000000")).status).toBe(404);
    expect((await api("/api/events/not-an-event")).status).toBe(404);
    expect(eventPath(ev)).toMatch(/^\/events\/pune-tech-summit-2027-[0-9a-f]{8}$/);
  });

  it("makes the short id unique in the database, not just in application code", async () => {
    const admin = await signUp("admin");
    const ev = await createEvent(admin.cookie, { code: "DUP-A" });
    const twin = `${ev.id.slice(0, 8)}-ffff-4fff-8fff-ffffffffffff`;
    await expect(
      env.DB.prepare(
        "INSERT INTO events (id, code, name, venue, category, starts_at, price_paise, total_seats, available_seats, created_at, updated_at) VALUES (?, 'DUP-B', 'Twin', 'V', 'other', ?, 0, 1, 1, 0, 0)",
      )
        .bind(twin, Date.now() + HOUR)
        .run(),
    ).rejects.toThrow(/UNIQUE/);
  });
});

describe("cities and discovery", () => {
  it("stores an optional city and exposes it", async () => {
    const admin = await signUp("admin");
    const withCity = await createEvent(admin.cookie, { code: "CITY-1", city: "  Pune " });
    const without = await createEvent(admin.cookie, { code: "CITY-2" });
    expect(withCity.city).toBe("Pune");
    expect(without.city).toBeNull();
  });

  it("keeps the city when an edit does not mention it", async () => {
    const admin = await signUp("admin");
    const ev = await createEvent(admin.cookie, { code: "CITY-3", city: "Mumbai" });
    const { city: _omit, ...rest } = eventBody({ code: "CITY-3", name: "Renamed show" });
    const res = await api(`/api/events/${ev.id}`, { method: "PUT", cookie: admin.cookie, body: rest });
    expect(res.json.event.city).toBe("Mumbai");
    expect(res.json.event.name).toBe("Renamed show");
  });

  it("filters search by city, ignoring case", async () => {
    const admin = await signUp("admin");
    await createEvent(admin.cookie, { code: "F-1", city: "Pune" });
    await createEvent(admin.cookie, { code: "F-2", city: "Mumbai" });
    const res = await api("/api/events/search?city=pune");
    expect(res.json.events.map((e: { code: string }) => e.code)).toEqual(["F-1"]);
  });

  it("counts only upcoming events per category and city", async () => {
    const admin = await signUp("admin");
    await createEvent(admin.cookie, { code: "D-1", city: "Pune", category: "concert", startsAt: soon(24) });
    await createEvent(admin.cookie, { code: "D-2", city: "pune", category: "concert", startsAt: soon(48) });
    await createEvent(admin.cookie, { code: "D-3", city: "Mumbai", category: "sports", startsAt: soon(72) });
    await env.DB.prepare("UPDATE events SET starts_at = ? WHERE code = 'D-3'").bind(Date.now() - HOUR).run();
    const { json } = await api("/api/discover");
    expect(json.categories).toEqual([expect.objectContaining({ slug: "concerts", count: 2 })]);
    expect(json.cities).toEqual([{ name: "Pune", slug: "pune", count: 2 }]);
  });
});
