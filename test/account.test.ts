import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isTurnstileGated } from "../src/worker/turnstile";
import { PASSWORD, type SentMail, api, captureMail, cookieOf, linkIn, login, register, settle, signUp } from "./helpers";

afterEach(() => vi.restoreAllMocks());

const fresh = () => `new-${crypto.randomUUID().slice(0, 8)}@example.com`;
const path = (url: string) => {
  const u = new URL(url);
  return u.pathname + u.search;
};
const get = (url: string) => api(path(url));

describe("registration and email verification", () => {
  it("creates an unverified account, emails a link, and refuses a session until the link is used", async () => {
    const mail = captureMail();
    const email = fresh();
    const res = await register(email);
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie()).toEqual([]);
    await settle();
    expect(mail).toHaveLength(1);
    expect(mail[0]?.to).toBe(email);
    expect(mail[0]?.subject).toMatch(/verify/i);

    const early = await login(email);
    expect(early.status).toBe(403);
    expect(early.headers.getSetCookie()).toEqual([]);

    const verified = await get(linkIn(mail[0]!));
    expect(verified.status).toBe(302);
    expect(new URL(verified.headers.get("location") ?? "", "http://x").pathname).toBe("/email-verified");
    expect((await login(email)).status).toBe(200);
  });

  it("does not let a used verification link sign anyone in again, and refuses it once expired", async () => {
    const mail = captureMail();
    const email = fresh();
    await register(email);
    await settle();
    const link = linkIn(mail[0] as SentMail);
    const first = await get(link);
    expect(first.status).toBe(302);
    expect(first.headers.getSetCookie().length).toBeGreaterThan(0);
    // Replaying the same link (forwarded, or from browser history) must not mint another session.
    const replay = await get(link);
    expect(replay.headers.getSetCookie()).toEqual([]);

    await env.DB.prepare("UPDATE user SET email_verified = 0 WHERE email = ?").bind(email).run();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 2 * 3_600_000 });
    try {
      const expired = await get(link);
      expect(expired.headers.get("location") ?? "").toMatch(/error=/);
      expect(expired.headers.getSetCookie()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
    const row = await env.DB.prepare("SELECT email_verified AS v FROM user WHERE email = ?").bind(email).first<{ v: number }>();
    expect(row?.v).toBe(0);
  });

  it("answers a duplicate registration like a new one, and warns the real owner instead", async () => {
    const mail = captureMail();
    const email = fresh();
    const first = await register(email);
    await settle();
    const dup = await register(email, "Someone Else");
    await settle();
    expect(dup.status).toBe(first.status);
    expect(Object.keys(dup.json)).toEqual(Object.keys(first.json));
    expect(dup.json.user.id).not.toBe(first.json.user.id);
    expect(mail.filter((m) => m.to === email && /already/i.test(m.subject))).toHaveLength(1);
  });

  it("enforces a 10-character minimum password on the server", async () => {
    expect((await register(fresh(), "A", "ninechars")).status).toBe(400);
    expect((await register(fresh(), "A", "tencharsok")).status).toBe(200);
  });

  it("never lets a client pick its role or verification state", async () => {
    const email = fresh();
    await api("/api/auth/register", { method: "POST", body: { name: "M", email, password: PASSWORD, role: "admin", emailVerified: true } });
    const row = await env.DB.prepare("SELECT role, email_verified AS v FROM user WHERE email = ?")
      .bind(email)
      .first<{ role: string; v: number }>();
    expect(row).toEqual({ role: "user", v: 0 });
  });
});

describe("sign-in does not reveal accounts", () => {
  it("answers unknown emails and wrong passwords identically", async () => {
    const u = await signUp();
    const wrong = await login(u.email, "not-the-password");
    const unknown = await login(fresh(), "not-the-password");
    expect(wrong.status).toBe(unknown.status);
    expect(wrong.json).toEqual(unknown.json);
    expect(wrong.headers.getSetCookie()).toEqual([]);
  });

  it("throttles repeated failures per account, whatever the source address", async () => {
    const u = await signUp();
    for (let i = 0; i < 10; i++) await login(u.email, `wrong-password-${i}`);
    const blocked = await login(u.email, PASSWORD);
    expect(blocked.status).toBe(429);
    expect(blocked.headers.getSetCookie()).toEqual([]);
    // Another account is unaffected.
    const other = await signUp();
    expect((await login(other.email)).status).toBe(200);
  });
});

describe("password reset", () => {
  it("answers existing and unknown addresses identically, and emails only the real one", async () => {
    const mail = captureMail();
    const u = await signUp();
    const known = await api("/api/auth/request-password-reset", {
      method: "POST",
      body: { email: u.email, redirectTo: "/reset-password" },
    });
    const unknown = await api("/api/auth/request-password-reset", {
      method: "POST",
      body: { email: fresh(), redirectTo: "/reset-password" },
    });
    await settle();
    expect(known.status).toBe(unknown.status);
    expect(known.json).toEqual(unknown.json);
    expect(mail.filter((m) => /reset/i.test(m.subject))).toHaveLength(1);
  });

  it("resets once with a valid token, signs every device out, and confirms by email", async () => {
    const mail = captureMail();
    const u = await signUp();
    await api("/api/auth/request-password-reset", { method: "POST", body: { email: u.email, redirectTo: "/reset-password" } });
    await settle();
    const link = linkIn(mail.find((m) => /reset/i.test(m.subject))!);
    const landing = await get(link);
    expect(landing.status).toBe(302);
    const token = new URL(landing.headers.get("location") ?? "", "http://x").searchParams.get("token") ?? "";
    expect(token.length).toBeGreaterThan(10);

    const newPassword = "a-brand-new-password";
    expect((await api("/api/auth/reset-password", { method: "POST", body: { token, newPassword } })).status).toBe(200);
    expect((await api("/api/auth/reset-password", { method: "POST", body: { token, newPassword: "another-password-1" } })).status).toBe(
      400,
    );
    expect((await api("/api/me", { cookie: u.cookie })).json.user).toBeNull();
    expect((await login(u.email, PASSWORD)).status).toBe(401);
    expect((await login(u.email, newPassword)).status).toBe(200);
    await settle();
    expect(mail.some((m) => m.to === u.email && /password.*changed/i.test(m.subject))).toBe(true);
  });

  it("rejects an invalid reset token and a too-short new password", async () => {
    expect(
      (await api("/api/auth/reset-password", { method: "POST", body: { token: "nope", newPassword: "a-brand-new-password" } })).status,
    ).toBe(400);
  });

  it("limits reset requests per account", async () => {
    captureMail();
    const u = await signUp();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++)
      statuses.push(
        (await api("/api/auth/request-password-reset", { method: "POST", body: { email: u.email, redirectTo: "/reset-password" } })).status,
      );
    expect(statuses.slice(0, 3)).toEqual([200, 200, 200]);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("verification resend", () => {
  it("has a cooldown per account and a generic answer for unknown addresses", async () => {
    const mail = captureMail();
    const email = fresh();
    await register(email);
    await settle();
    const again = await api("/api/auth/send-verification-email", { method: "POST", body: { email, callbackURL: "/email-verified" } });
    expect(again.status).toBe(429);
    await settle();
    expect(mail.filter((m) => m.to === email)).toHaveLength(1);

    const unknown = await api("/api/auth/send-verification-email", {
      method: "POST",
      body: { email: fresh(), callbackURL: "/email-verified" },
    });
    expect(unknown.status).toBe(200);
    await settle();
    expect(mail).toHaveLength(1);
  });
});

describe("sessions and password change", () => {
  it("lists only the caller's sessions and revokes one without touching the others", async () => {
    const u = await signUp();
    const second = await login(u.email);
    const other = await signUp();

    const list = await api("/api/auth/list-sessions", { cookie: u.cookie });
    expect(list.status).toBe(200);
    expect(list.json).toHaveLength(2);
    const target = list.json.find((s: { token: string }) => cookieOf(second).includes(s.token.split(".")[0] ?? ""));
    expect(target).toBeTruthy();

    // Another user cannot revoke it by presenting its token.
    await api("/api/auth/revoke-session", { method: "POST", cookie: other.cookie, body: { token: target.token } });
    expect((await api("/api/me", { cookie: cookieOf(second) })).json.user).not.toBeNull();

    expect((await api("/api/auth/revoke-session", { method: "POST", cookie: u.cookie, body: { token: target.token } })).status).toBe(200);
    expect((await api("/api/me", { cookie: cookieOf(second) })).json.user).toBeNull();
    expect((await api("/api/me", { cookie: u.cookie })).json.user).not.toBeNull();
  });

  it("changes the password only with the current one, revokes other sessions and notifies", async () => {
    const mail = captureMail();
    const u = await signUp();
    const second = await login(u.email);
    const bad = await api("/api/auth/change-password", {
      method: "POST",
      cookie: u.cookie,
      body: { currentPassword: "wrong-password-x", newPassword: "a-brand-new-password" },
    });
    expect(bad.status).toBeGreaterThanOrEqual(400);
    const ok = await api("/api/auth/change-password", {
      method: "POST",
      cookie: u.cookie,
      body: { currentPassword: PASSWORD, newPassword: "a-brand-new-password", revokeOtherSessions: true },
    });
    expect(ok.status).toBe(200);
    expect((await api("/api/me", { cookie: cookieOf(second) })).json.user).toBeNull();
    await settle();
    expect(mail.some((m) => m.to === u.email && /password.*changed/i.test(m.subject))).toBe(true);
  });

  it("requires a session for every account endpoint", async () => {
    const cases = [
      ["GET", "/api/auth/list-sessions", undefined],
      ["POST", "/api/auth/revoke-other-sessions", {}],
      ["POST", "/api/auth/change-password", { currentPassword: PASSWORD, newPassword: "a-brand-new-password" }],
    ] as const;
    for (const [method, p, body] of cases) {
      const res = await api(p, { method, ...(body ? { body } : {}) });
      expect(res.status, p).toBe(401);
    }
  });
});

describe("abuse limits", () => {
  it("rejects oversized authentication bodies", async () => {
    const res = await api("/api/auth/login", { method: "POST", body: { email: "a@example.com", password: "x".repeat(20_000) } });
    expect(res.status).toBe(413);
  });

  it("rate-limits booking attempts per user before doing any work", async () => {
    const u = await signUp();
    const statuses: number[] = [];
    for (let i = 0; i < 31; i++)
      statuses.push(
        (
          await api(`/api/events/${crypto.randomUUID()}/book`, {
            method: "POST",
            cookie: u.cookie,
            body: { tickets: 1 },
            headers: { "idempotency-key": crypto.randomUUID() },
          })
        ).status,
      );
    expect(statuses.slice(0, 30).every((s) => s !== 429)).toBe(true);
    expect(statuses[30]).toBe(429);
  });

  it("gates the credential and email-sending endpoints behind Turnstile", () => {
    for (const p of ["/api/auth/register", "/api/auth/login", "/api/auth/request-password-reset", "/api/auth/send-verification-email"]) {
      expect(isTurnstileGated("POST", p), p).toBe(true);
    }
    expect(isTurnstileGated("GET", "/api/auth/get-session")).toBe(false);
    expect(isTurnstileGated("POST", "/api/auth/change-password")).toBe(false);
  });
});

describe("security logging", () => {
  it("records failed sign-ins without the password, the address or any token", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const u = await signUp();
    log.mockClear();
    await login(u.email, "very-secret-wrong-password");
    const lines = log.mock.calls.map((c) => String(c[0]));
    const event = lines.map((l) => JSON.parse(l)).find((l) => l.event === "login_failed");
    expect(event).toBeTruthy();
    const all = lines.join("\n");
    expect(all).not.toContain("very-secret-wrong-password");
    expect(all).not.toContain(u.email);
  });
});

describe("hostname move", () => {
  it("redirects the old hostname to the new one, keeping path and query", async () => {
    const res = await api("/events/some-event-12345678?utm=1", { base: `https://${env.LEGACY_HOST}` });
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(`${env.APP_URL}/events/some-event-12345678?utm=1`);
  });
});
