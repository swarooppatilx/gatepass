import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach } from "vitest";

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

// Children before parents so foreign keys hold. Each test starts from an empty database.
const TABLES = ["check_ins", "tickets", "bookings", "events", "rate_limit", "verification", "account", "session", "user"];
beforeEach(async () => {
  await env.DB.batch(TABLES.map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});
