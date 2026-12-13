import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { HOUR, api, createEvent, signUp } from "./helpers";

const seedOf = async (id: string) =>
  (await env.DB.prepare("SELECT avatar_seed AS s FROM user WHERE id = ?").bind(id).first<{ s: string | null }>())?.s;

describe("profile avatars", () => {
  it("gives every new account its own random seed, shown on /api/me", async () => {
    const a = await signUp();
    const b = await signUp();
    const sa = await seedOf(a.id);
    const sb = await seedOf(b.id);
    expect(sa).toMatch(/^[a-z0-9]{8,24}$/);
    expect(sb).not.toBe(sa);
    // The seed is random: it must not be the id or any part of the email, since other users can see it.
    expect(a.id).not.toContain(sa as string);
    expect(a.email).not.toContain(sa as string);
    expect((await api("/api/me", { cookie: a.cookie })).json.user.avatarSeed).toBe(sa);
  });

  it("lets a signed-in user change only their own avatar, and persists it", async () => {
    const a = await signUp();
    const b = await signUp();
    const before = await seedOf(b.id);
    const res = await api("/api/me/avatar", { method: "PUT", cookie: a.cookie, body: { seed: "abcd1234wxyz" } });
    expect(res.status).toBe(200);
    expect(await seedOf(a.id)).toBe("abcd1234wxyz");
    expect((await api("/api/me", { cookie: a.cookie })).json.user.avatarSeed).toBe("abcd1234wxyz");
    expect(await seedOf(b.id)).toBe(before);
  });

  it("ignores any user id in the request: identity comes from the session", async () => {
    const a = await signUp();
    const b = await signUp();
    const before = await seedOf(b.id);
    await api("/api/me/avatar", { method: "PUT", cookie: a.cookie, body: { seed: "mine12345678", userId: b.id, id: b.id } });
    expect(await seedOf(b.id)).toBe(before);
    expect(await seedOf(a.id)).toBe("mine12345678");
  });

  it("requires a session", async () => {
    const res = await api("/api/me/avatar", { method: "PUT", body: { seed: "abcd1234wxyz" } });
    expect(res.status).toBe(401);
  });

  it.each([["short"], ["UPPERCASE1234"], ["has space 1234"], ["../../etc/passwd"], ["x".repeat(25)], [""]])(
    "rejects the seed %j and changes nothing",
    async (seed) => {
      const a = await signUp();
      const before = await seedOf(a.id);
      const res = await api("/api/me/avatar", { method: "PUT", cookie: a.cookie, body: { seed } });
      expect(res.status).toBe(400);
      expect(await seedOf(a.id)).toBe(before);
    },
  );

  it("cannot be set at sign-up or through Better Auth's own update endpoint", async () => {
    const email = `av-${crypto.randomUUID().slice(0, 6)}@example.com`;
    await api("/api/auth/register", {
      method: "POST",
      body: { name: "Av", email, password: "correct-horse-battery", avatarSeed: "attackerchosen1" },
    });
    const row = await env.DB.prepare("SELECT avatar_seed AS s FROM user WHERE email = ?").bind(email).first<{ s: string }>();
    expect(row?.s).not.toBe("attackerchosen1");
    const u = await signUp();
    await api("/api/auth/update-user", { method: "POST", cookie: u.cookie, body: { avatarSeed: "attackerchosen1" } });
    expect(await seedOf(u.id)).not.toBe("attackerchosen1");
  });

  it("shows attendees' avatar seeds to admins, but never a credential", async () => {
    const admin = await signUp("admin");
    const user = await signUp();
    const event = await createEvent(admin.cookie, { startsAt: new Date(Date.now() + 48 * HOUR).toISOString() });
    await api(`/api/events/${event.id}/book`, {
      method: "POST",
      cookie: user.cookie,
      headers: { "idempotency-key": crypto.randomUUID() },
      body: { tickets: 1 },
    });
    const seats = (await api(`/api/admin/events/${event.id}/tickets`, { cookie: admin.cookie })).json.tickets;
    expect(seats[0].holder.avatarSeed).toBe(await seedOf(user.id));
    expect(JSON.stringify(seats)).not.toContain("TKT1.");
  });
});
