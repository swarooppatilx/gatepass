import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { getAuth } from "./auth";
import { AppError } from "./errors";
import type { Role } from "../shared/types";
import type { AppEnv } from "./middleware";
import { imageUpload } from "./routes/images";
import { admin, checkIn, tickets } from "./routes/tickets";
import bookings from "./routes/bookings";
import events from "./routes/events";
import { createPagesApp } from "./routes/pages";
import { discover } from "./services/events";
import { turnstileGuard } from "./turnstile";

const app = new Hono<AppEnv>();

app.use("*", secureHeaders());

app.onError((err, c) => {
  if (err instanceof AppError) {
    return c.json({ error: { code: err.code, message: err.message, details: err.details } }, err.status);
  }
  console.error("unhandled error", err instanceof Error ? err.message : "unknown");
  return c.json({ error: { code: "INTERNAL", message: "Something went wrong" } }, 500);
});

// Only /api/* and the public page routes reach the Worker first; anything else listed in run_worker_first
// but unhandled here is a static file.
app.notFound((c) =>
  c.req.path.startsWith("/api/") ? c.json({ error: { code: "NOT_FOUND", message: "Not found" } }, 404) : c.env.ASSETS.fetch(c.req.raw),
);

// Turnstile protects credential endpoints only; the token travels in a header so the body stays untouched.
const GATED = new Set(["/api/auth/register", "/api/auth/login", "/api/auth/sign-up/email", "/api/auth/sign-in/email"]);
app.use("/api/auth/*", async (c, next) => {
  if (c.req.method === "POST" && GATED.has(c.req.path)) {
    const ok = await turnstileGuard(c.env, c.req.header("x-turnstile-token") ?? null, c.req.header("cf-connecting-ip") ?? null);
    if (!ok) throw new AppError(400, "TURNSTILE_FAILED", "Bot check failed. Please retry.");
  }
  await next();
});

// The assessment's /register and /login map onto Better Auth's email/password handlers.
const ALIASES: Record<string, string> = { "/api/auth/register": "/api/auth/sign-up/email", "/api/auth/login": "/api/auth/sign-in/email" };
app.all("/api/auth/*", (c) => {
  const target = ALIASES[c.req.path];
  const req = target ? new Request(new URL(target, c.req.url), c.req.raw) : c.req.raw;
  return getAuth(c.env).handler(req);
});

// Public counts behind category and city discovery.
app.get("/api/discover", async (c) => c.json(await discover(c.env)));
app.route("/api/events", imageUpload);
app.route("/api/events", events);
app.route("/api/bookings", bookings);
app.route("/api/check-in", checkIn);
app.route("/api/tickets", tickets);
app.route("/api/admin", admin);
// Public, non-secret runtime config for the SPA (Turnstile site keys are meant to be public).
app.get("/api/config", (c) => c.json({ turnstileSiteKey: c.env.TURNSTILE_SITE_KEY, imagesEnabled: Boolean(c.env.CLOUDINARY_API_SECRET) }));
// Signed-out is a normal state for the SPA, so this answers 200 with null rather than a 401 that logs as a browser error.
app.get("/api/me", async (c) => {
  const session = await getAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ user: null });
  const { id, name, email } = session.user;
  return c.json({ user: { id, name, email, role: (session.user as { role?: Role }).role ?? "user" } });
});

// The built SPA shell, which the pages app fills with per-page tags and content.
app.route(
  "/",
  createPagesApp(async (c) => (await c.env.ASSETS.fetch(new URL("/", c.req.url))).text()),
);

export default app;
