import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { waitUntil } from "cloudflare:workers";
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
import { avatar } from "./routes/avatar";
import { profile } from "./routes/profile";
import { hit, peek } from "./rate-limit";
import { securityLog, tag } from "./security-log";
import { passwordChangedMail, sendEmail } from "./services/email";
import { isTurnstileGated, turnstileGuard } from "./turnstile";

const MAX_LOGIN_FAILURES = 10;
const RESET_REQUESTS = new Set(["/api/auth/request-password-reset", "/api/auth/forget-password"]);
const EMAIL_SENDERS = new Set([...RESET_REQUESTS, "/api/auth/send-verification-email"]);

const app = new Hono<AppEnv>();

app.use("*", secureHeaders());

app.onError((err, c) => {
  if (err instanceof AppError) {
    if (err.status === 401 || err.status === 403)
      securityLog("access_denied", { status: err.status, method: c.req.method, path: c.req.path });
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

// The service moved hostnames; the old one only exists to send people (and crawlers) to the new address.
app.use("*", async (c, next) => {
  const url = new URL(c.req.url);
  if (c.env.LEGACY_HOST && url.hostname === c.env.LEGACY_HOST)
    return c.redirect(new URL(url.pathname + url.search, c.env.APP_URL).toString(), 301);
  await next();
});

// Request bodies are small by design; refusing the rest early keeps abusive payloads cheap.
const tooLarge = (c: Context) => c.json({ error: { code: "PAYLOAD_TOO_LARGE", message: "Request is too large" } }, 413);
app.use("/api/*", bodyLimit({ maxSize: 64 * 1024, onError: tooLarge }));
app.use("/api/auth/*", bodyLimit({ maxSize: 16 * 1024, onError: tooLarge }));

// Turnstile protects the endpoints that create accounts, test credentials or send email; the token travels in a header.
app.use("/api/auth/*", async (c, next) => {
  if (isTurnstileGated(c.req.method, c.req.path)) {
    const ok = await turnstileGuard(c.env, c.req.header("x-turnstile-token") ?? null, c.req.header("cf-connecting-ip") ?? null);
    if (!ok) {
      securityLog("turnstile_failed", { path: c.req.path });
      throw new AppError(400, "TURNSTILE_FAILED", "Bot check failed. Please retry.");
    }
  }
  await next();
});

// The assessment's /register and /login map onto Better Auth's email/password handlers.
const ALIASES: Record<string, string> = { "/api/auth/register": "/api/auth/sign-up/email", "/api/auth/login": "/api/auth/sign-in/email" };

const SESSION_REVOKERS = new Set(["/api/auth/revoke-session", "/api/auth/revoke-other-sessions", "/api/auth/revoke-sessions"]);
const throttled = (c: Context) =>
  c.json({ error: { code: "RATE_LIMITED", message: "Too many attempts. Please wait and try again." } }, 429);

app.all("/api/auth/*", async (c) => {
  const raw = c.req.raw;
  const target = ALIASES[c.req.path];
  const path = target ?? c.req.path;
  const post = c.req.method === "POST";
  const ip = c.req.header("cf-connecting-ip") ?? null;
  const auth = getAuth(c.env);

  // Per-account and per-address limits sit in front of Better Auth's own per-IP limiter. The account key is a hash,
  // and unknown addresses are counted exactly like real ones, so a limit never reveals whether an account exists.
  let account: string | null = null;
  if (post && (path === "/api/auth/sign-in/email" || path === "/api/auth/sign-up/email" || EMAIL_SENDERS.has(path))) {
    const body = (await raw
      .clone()
      .json()
      .catch(() => null)) as { email?: unknown } | null;
    account = typeof body?.email === "string" ? await tag(body.email.trim()) : null;
  }
  const ipTag = await tag(ip);
  if (account) {
    if (path === "/api/auth/sign-in/email" && (await peek(c.env, `login-fail:${account}`, 900)) >= MAX_LOGIN_FAILURES) {
      securityLog("login_throttled", { account, ip: ipTag });
      return throttled(c);
    }
    if (RESET_REQUESTS.has(path) && ((await hit(c.env, `reset:${account}`, 3600)) > 3 || (await hit(c.env, `reset-ip:${ip}`, 3600)) > 20)) {
      securityLog("rate_limited", { limit: "password_reset", account, ip: ipTag });
      return throttled(c);
    }
    if (path === "/api/auth/send-verification-email") {
      const over =
        (await hit(c.env, `verify:${account}`, 60)) > 1 ||
        (await hit(c.env, `verify-hour:${account}`, 3600)) > 5 ||
        (await hit(c.env, `verify-ip:${ip}`, 3600)) > 20;
      if (over) {
        securityLog("rate_limited", { limit: "verification_resend", account, ip: ipTag });
        return throttled(c);
      }
    }
    // The email sent at sign-up counts toward the resend cooldown.
    if (path === "/api/auth/sign-up/email") await hit(c.env, `verify:${account}`, 60);
  }

  const changer = post && path === "/api/auth/change-password" ? await auth.api.getSession({ headers: raw.headers }) : null;
  const res = await auth.handler(target ? new Request(new URL(target, c.req.url), raw) : raw);

  if (path === "/api/auth/sign-in/email" && res.status >= 400) {
    if (account) await hit(c.env, `login-fail:${account}`, 900);
    securityLog("login_failed", { status: res.status, account, ip: ipTag });
  } else if (path === "/api/auth/sign-up/email") {
    securityLog("registration", { status: res.status, ip: ipTag });
  } else if (RESET_REQUESTS.has(path)) {
    securityLog("password_reset_requested", { status: res.status, ip: ipTag });
  } else if (post && SESSION_REVOKERS.has(path)) {
    securityLog("session_revoked", { status: res.status, scope: path.split("/").pop() ?? null });
  } else if (changer && res.ok) {
    securityLog("password_changed", { user: changer.user.id });
    waitUntil(sendEmail(c.env, passwordChangedMail(changer.user)));
  }
  return res;
});

// Public counts behind category and city discovery.
app.get("/api/discover", async (c) => c.json(await discover(c.env)));
app.route("/api/events", imageUpload);
app.route("/api/events", events);
app.route("/api/me/avatar", avatar);
app.route("/api/me/profile", profile);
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
  const { id, name, email, emailVerified } = session.user;
  const { role = "user", avatarSeed = null } = session.user as { role?: Role; avatarSeed?: string | null };
  return c.json({ user: { id, name, email, emailVerified, role, avatarSeed } });
});

// The built SPA shell, which the pages app fills with per-page tags and content.
app.route(
  "/",
  createPagesApp(async (c) => (await c.env.ASSETS.fetch(new URL("/", c.req.url))).text()),
);

export default app;
