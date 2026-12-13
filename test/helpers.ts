import { env, exports } from "cloudflare:workers";
import { vi } from "vitest";
import type { EventDto } from "../src/shared/types";

export const ORIGIN = env.APP_URL;

type Init = { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string>; base?: string };

/** Calls the real Worker (routing, middleware, Better Auth) exactly as a browser would. */
let ipCounter = 0;
export async function api(path: string, { method = "GET", body, cookie, headers = {}, base = ORIGIN }: Init = {}) {
  const res = await exports.default.fetch(
    new Request(new URL(path, base), {
      method,
      redirect: "manual", // tests assert on the redirect itself, e.g. where a verification link sends the browser
      headers: {
        origin: ORIGIN,
        // A distinct client IP per call keeps Better Auth's per-IP rate limiter out of unrelated tests.
        "cf-connecting-ip": `10.${(++ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter & 255}`,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  );
  const text = await res.text();
  return { status: res.status, headers: res.headers, json: text ? (JSON.parse(text) as any) : null };
}

let counter = 0;

export const PASSWORD = "correct-horse-battery";

/** Registers through the public API only (no session yet: new accounts must verify their email first). */
export const register = (email: string, name = "Test User", password = PASSWORD) =>
  api("/api/auth/register", { method: "POST", body: { name, email, password, callbackURL: "/email-verified" } });

export const login = (email: string, password = PASSWORD) => api("/api/auth/login", { method: "POST", body: { email, password } });

export const cookieOf = (res: { headers: Headers }) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

/** Registers a user, marks the email verified (as the emailed link would) and signs in. Returns the session cookie. */
export async function signUp(role: "user" | "staff" | "admin" = "user") {
  const email = `user${++counter}-${crypto.randomUUID().slice(0, 6)}@example.com`;
  const res = await register(email);
  if (res.status !== 200) throw new Error(`signUp failed: ${res.status} ${JSON.stringify(res.json)}`);
  const id: string = res.json.user.id;
  // Roles can only be granted server-side; there is deliberately no API for it.
  await env.DB.prepare("UPDATE user SET role = ?, email_verified = 1 WHERE id = ?").bind(role, id).run();
  const session = await login(email);
  if (session.status !== 200) throw new Error(`signUp login failed: ${session.status} ${JSON.stringify(session.json)}`);
  return { id, email, cookie: cookieOf(session) };
}

export const HOUR = 3_600_000;

export function eventBody(overrides: Record<string, unknown> = {}) {
  return {
    code: `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    name: "Test Concert",
    description: "A test event",
    venue: "Test Arena, Bengaluru",
    category: "concert",
    startsAt: new Date(Date.now() + 48 * HOUR).toISOString(),
    pricePaise: 50_000,
    totalSeats: 100,
    ...overrides,
  };
}

export async function createEvent(adminCookie: string, overrides: Record<string, unknown> = {}) {
  const res = await api("/api/events", { method: "POST", cookie: adminCookie, body: eventBody(overrides) });
  if (res.status !== 201) throw new Error(`createEvent failed: ${res.status} ${JSON.stringify(res.json)}`);
  return res.json.event as EventDto;
}

export type SentMail = { to: string; subject: string; text: string; html: string };

/** Stands in for Resend: records every email the Worker sends and answers 200. Restore with vi.restoreAllMocks(). */
export function captureMail(): SentMail[] {
  const sent: SentMail[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (url.hostname !== "api.resend.com") throw new Error(`unexpected fetch ${url}`);
    const body = JSON.parse(String(init?.body));
    sent.push({ to: body.to[0], subject: body.subject, text: body.text, html: body.html });
    return Response.json({ id: "email_1" });
  });
  return sent;
}

/** Emails are sent after the response (waitUntil); give them a moment to land. */
export const settle = () => new Promise((r) => setTimeout(r, 120));

export const linkIn = (mail: SentMail) => /https?:\/\/\S+/.exec(mail.text)?.[0] ?? "";
