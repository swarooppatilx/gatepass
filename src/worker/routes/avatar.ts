import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { updateAvatarSchema } from "../../shared/avatar";
import { user } from "../db/schema";
import { type AppEnv, requireUser } from "../middleware";
import { limit } from "../rate-limit";
import { jsonBody, parse } from "../validate";

export const avatar = new Hono<AppEnv>();

// Identity comes from the session: a user can only ever change their own picture.
avatar.put("/", requireUser, limit("avatar", 30, 60), async (c) => {
  const { seed } = parse(updateAvatarSchema, await jsonBody(c.req.raw));
  await drizzle(c.env.DB).update(user).set({ avatarSeed: seed, updatedAt: new Date() }).where(eq(user.id, c.var.user.id));
  return c.json({ avatarSeed: seed });
});
