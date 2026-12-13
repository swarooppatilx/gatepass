import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { defaultDisplayName } from "../src/shared/displayName";
import { api, signUp } from "./helpers";

const nameOf = async (id: string) => (await env.DB.prepare("SELECT name FROM user WHERE id = ?").bind(id).first<{ name: string }>())?.name;

describe("display name", () => {
  it.each([
    ["swaroop.patil@example.com", "Swaroop Patil"],
    ["asha_rao+tickets@example.com", "Asha Rao"],
    ["john-smith@example.com", "John Smith"],
    ["a@example.com", "Guest"],
    ["+@example.com", "Guest"],
  ])("derives a readable placeholder from %s", (email, expected) => {
    expect(defaultDisplayName(email)).toBe(expected);
  });

  it("never exceeds the name limit, however long the address", () => {
    expect(defaultDisplayName(`${"x".repeat(200)}@example.com`).length).toBeLessThanOrEqual(80);
  });

  it("lets a signed-in user change only their own name, and persists it", async () => {
    const a = await signUp();
    const b = await signUp();
    const before = await nameOf(b.id);
    const res = await api("/api/me/profile", { method: "PUT", cookie: a.cookie, body: { name: "  Asha Rao  " } });
    expect(res.status).toBe(200);
    expect(res.json.name).toBe("Asha Rao");
    expect(await nameOf(a.id)).toBe("Asha Rao");
    expect((await api("/api/me", { cookie: a.cookie })).json.user.name).toBe("Asha Rao");
    expect(await nameOf(b.id)).toBe(before);
  });

  it("ignores any user id in the request: identity comes from the session", async () => {
    const a = await signUp();
    const b = await signUp();
    const before = await nameOf(b.id);
    await api("/api/me/profile", { method: "PUT", cookie: a.cookie, body: { name: "Mine Only", userId: b.id, id: b.id } });
    expect(await nameOf(b.id)).toBe(before);
    expect(await nameOf(a.id)).toBe("Mine Only");
  });

  it("requires a session", async () => {
    expect((await api("/api/me/profile", { method: "PUT", body: { name: "Asha Rao" } })).status).toBe(401);
  });

  it.each([[""], ["A"], ["   "], ["x".repeat(81)], [42], [null]])("rejects the name %j and changes nothing", async (name) => {
    const a = await signUp();
    const before = await nameOf(a.id);
    const res = await api("/api/me/profile", { method: "PUT", cookie: a.cookie, body: { name } });
    expect(res.status).toBe(400);
    expect(await nameOf(a.id)).toBe(before);
  });
});
