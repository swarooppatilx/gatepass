import { env, exports } from "cloudflare:workers";
import type { EventDto } from "../src/shared/types";

export const ORIGIN = env.APP_URL;

type Init = { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> };

/** Calls the real Worker (routing, middleware, Better Auth) exactly as a browser would. */
let ipCounter = 0;
export async function api(path: string, { method = "GET", body, cookie, headers = {} }: Init = {}) {
  const res = await exports.default.fetch(
    new Request(new URL(path, ORIGIN), {
      method,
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

/** Registers a user through the public API and returns the session cookie. */
export async function signUp(role: "user" | "staff" | "admin" = "user") {
  const email = `user${++counter}-${crypto.randomUUID().slice(0, 6)}@example.com`;
  const res = await api("/api/auth/register", { method: "POST", body: { name: "Test User", email, password: "correct-horse-battery" } });
  if (res.status !== 200) throw new Error(`signUp failed: ${res.status} ${JSON.stringify(res.json)}`);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const id: string = res.json.user.id;
  // Roles can only be granted server-side; there is deliberately no API for it.
  if (role !== "user") await env.DB.prepare("UPDATE user SET role = ? WHERE id = ?").bind(role, id).run();
  return { id, email, cookie };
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
