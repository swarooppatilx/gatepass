import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { api, login, register, signUp } from "./helpers";

describe("authentication", () => {
  it("registers an unverified user without a session, then sets a secure session cookie on sign-in", async () => {
    const res = await api("/api/auth/register", {
      method: "POST",
      body: { name: "Asha", email: "asha@example.com", password: "correct-horse-battery" },
    });
    expect(res.status).toBe(200);
    expect(res.json.user.email).toBe("asha@example.com");
    expect(res.json.user.emailVerified).toBe(false);
    expect(res.headers.getSetCookie()).toEqual([]);
    expect(JSON.stringify(res.json)).not.toMatch(/password|hash/i);

    await env.DB.prepare("UPDATE user SET email_verified = 1 WHERE email = 'asha@example.com'").run();
    const session = await login("asha@example.com");
    const cookie = session.headers.getSetCookie().join(";");
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(JSON.stringify(session.json)).not.toMatch(/password|hash/i);
  });

  it("logs in with correct credentials and rejects a wrong password", async () => {
    await register("asha@example.com", "Asha");
    await env.DB.prepare("UPDATE user SET email_verified = 1 WHERE email = 'asha@example.com'").run();
    expect((await login("asha@example.com")).status).toBe(200);
    expect((await login("asha@example.com", "wrong-password-1")).status).toBe(401);
  });

  it("rejects short passwords, and a duplicate email creates no second account", async () => {
    const short = await api("/api/auth/register", { method: "POST", body: { name: "A", email: "a@example.com", password: "short" } });
    expect(short.status).toBe(400);
    const owner = await signUp();
    const dup = await register(owner.email, "B");
    // The reply is the same as for a new address (so it reveals nothing), but no account is added or changed.
    expect(dup.status).toBe(200);
    const rows = await env.DB.prepare("SELECT name FROM user WHERE email = ?").bind(owner.email).all<{ name: string }>();
    expect(rows.results).toEqual([{ name: "Test User" }]);
    expect((await login(owner.email)).status).toBe(200);
  });

  it("ignores a role supplied at registration (no self-service privilege escalation)", async () => {
    const res = await api("/api/auth/register", {
      method: "POST",
      body: { name: "Mallory", email: "m@example.com", password: "correct-horse-battery", role: "admin" },
    });
    const row = await env.DB.prepare("SELECT role FROM user WHERE email = 'm@example.com'").first<{ role: string }>();
    expect(res.status === 200 || res.status === 400).toBe(true);
    expect(row?.role ?? "user").toBe("user");
  });

  it("serves the current user only with a valid session, including role", async () => {
    expect((await api("/api/me")).json).toEqual({ user: null });
    const admin = await signUp("admin");
    const me = await api("/api/me", { cookie: admin.cookie });
    expect(me.status).toBe(200);
    expect(me.json.user).toMatchObject({ id: admin.id, role: "admin" });
  });

  it("rejects cross-origin state-changing auth requests (CSRF protection stays on)", async () => {
    const res = await api("/api/auth/login", {
      method: "POST",
      headers: { origin: "https://evil.example" },
      body: { email: "a@example.com", password: "correct-horse-battery" },
    });
    expect(res.status).toBe(403);
  });

  it("enforces Turnstile when configured and fails closed on a missing token", async () => {
    const { turnstileGuard } = await import("../src/worker/turnstile");
    const ok = await turnstileGuard({ ...env, TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "secret" }, "tok", "1.2.3.4", async () =>
      Response.json({ success: true }),
    );
    expect(ok).toBe(true);
    const missing = await turnstileGuard({ ...env, TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "secret" }, null, null, async () =>
      Response.json({ success: true }),
    );
    expect(missing).toBe(false);
    const rejected = await turnstileGuard({ ...env, TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "secret" }, "tok", null, async () =>
      Response.json({ success: false }),
    );
    expect(rejected).toBe(false);
    expect(await turnstileGuard(env, null, null)).toBe(true); // not configured → skipped
  });
});
