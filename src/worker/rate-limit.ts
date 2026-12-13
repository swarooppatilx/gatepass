import { createMiddleware } from "hono/factory";
import { AppError } from "./errors";
import type { AppEnv } from "./middleware";
import { securityLog, tag } from "./security-log";

/**
 * Fixed-window counters in D1 (the same table Better Auth uses, under an `app:` key prefix): Worker isolates share
 * no memory, so an in-process limiter would protect nothing. One upsert counts the hit and reports the new total.
 */
export async function hit(env: Pick<Env, "DB">, key: string, windowSec: number, now = Date.now()): Promise<number> {
  const k = `app:${key}`;
  const row = await env.DB.prepare(
    `INSERT INTO rate_limit (id, key, count, last_request) VALUES (?1, ?1, 1, ?2)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN ?2 - last_request >= ?3 THEN 1 ELSE count + 1 END,
       last_request = CASE WHEN ?2 - last_request >= ?3 THEN ?2 ELSE last_request END
     RETURNING count`,
  )
    .bind(k, now, windowSec * 1000)
    .first<{ count: number }>();
  return row?.count ?? 1;
}

/** Reads a counter without counting: used to refuse sign-in while an account has too many recent failures. */
export async function peek(env: Pick<Env, "DB">, key: string, windowSec: number, now = Date.now()): Promise<number> {
  const row = await env.DB.prepare("SELECT count, last_request AS lastRequest FROM rate_limit WHERE key = ?")
    .bind(`app:${key}`)
    .first<{ count: number; lastRequest: number }>();
  return row && now - row.lastRequest < windowSec * 1000 ? row.count : 0;
}

/** Counts per user when signed in, otherwise per source address. Runs before any work so refused calls stay cheap. */
export const limit = (name: string, max: number, windowSec: number) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const who = c.get("user")?.id ?? c.req.header("cf-connecting-ip") ?? "unknown";
    if ((await hit(c.env, `${name}:${who}`, windowSec)) > max) {
      securityLog("rate_limited", { limit: name, who: await tag(who) });
      throw new AppError(429, "RATE_LIMITED", "Too many requests. Please wait a moment and try again.");
    }
    await next();
  });
