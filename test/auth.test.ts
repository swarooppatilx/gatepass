import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { api, signUp } from "./helpers";

describe("authentication", () => {
  it("registers a user, sets a secure session cookie and never exposes password data", async () => {
    const res = await api("/api/auth/register", {
      method: "POST",
      body: { name: "Asha", email: "asha@example.com", password: "correct-horse-battery" },
    });
    expect(res.status).toBe(200);
    expect(res.json.user.email).toBe("asha@example.com");
    expect(JSON.stringify(res.json)).not.toMatch(/password|hash/i);
    const cookie = res.headers.getSetCookie().join(";");
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
  });

  it("logs in with correct credentials and rejects a wrong password", async () => {
    await api("/api/auth/register", {
      method: "POST",
      body: { name: "Asha", email: "asha@example.com", password: "correct-horse-battery" },
    });
    const ok = await api("/api/auth/login", { method: "POST", body: { email: "asha@example.com", password: "correct-horse-battery" } });
    expect(ok.status).toBe(200);
    const bad = await api("/api/auth/login", { method: "POST", body: { email: "asha@example.com", password: "wrong-password-1" } });
    expect(bad.status).toBe(401);
  });

  it("rejects short passwords and duplicate emails", async () => {
    const short = await api("/api/auth/register", { method: "POST", body: { name: "A", email: "a@example.com", password: "short" } });
    expect(short.status).toBe(400);
    await signUp();
    const u = await env.DB.prepare("SELECT email FROM user LIMIT 1").first<{ email: string }>();
    const dup = await api("/api/auth/register", {
      method: "POST",
      body: { name: "B", email: u!.email, password: "correct-horse-battery" },
    });
    expect(dup.status).toBeGreaterThanOrEqual(400);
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
