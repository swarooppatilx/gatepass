import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { updateProfileSchema } from "../../shared/displayName";
import { user } from "../db/schema";
import { type AppEnv, requireUser } from "../middleware";
import { limit } from "../rate-limit";
import { jsonBody, parse } from "../validate";

export const profile = new Hono<AppEnv>();

// Identity comes from the session: a user can only ever rename themselves.
profile.put("/", requireUser, limit("profile", 30, 60), async (c) => {
  const { name } = parse(updateProfileSchema, await jsonBody(c.req.raw));
  await drizzle(c.env.DB).update(user).set({ name, updatedAt: new Date() }).where(eq(user.id, c.var.user.id));
  return c.json({ name });
});
