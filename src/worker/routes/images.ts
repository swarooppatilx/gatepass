import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { z } from "zod";
import { events } from "../db/schema";
import { AppError } from "../errors";
import { type AppEnv, requireRole, requireUser } from "../middleware";
import { getEvent, toEventDto } from "../services/events";
import { jsonBody, parse } from "../validate";

/*
 * Images live on Cloudinary. The browser uploads straight to Cloudinary with parameters this Worker signs
 * (the API secret never leaves the Worker), then tells us the resulting URL, which we only accept if it
 * points at our cloud and this event's folder.
 */
const configured = (env: Env) => {
  if (!env.CLOUDINARY_API_SECRET || !env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY) {
    throw new AppError(503, "IMAGES_UNAVAILABLE", "Image uploads are not configured");
  }
  return { cloud: env.CLOUDINARY_CLOUD_NAME, key: env.CLOUDINARY_API_KEY, secret: env.CLOUDINARY_API_SECRET };
};

const ALLOWED_FORMATS = "jpg,png,webp";

async function sha1Hex(text: string) {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text)); // Cloudinary's signature scheme mandates SHA-1
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const imageUpload = new Hono<AppEnv>();
imageUpload.use("/:id/image/*", requireUser, requireRole("admin"));
imageUpload.use("/:id/image", requireUser, requireRole("admin"));

imageUpload.post("/:id/image/signature", async (c) => {
  const { cloud, key, secret } = configured(c.env);
  const event = await getEvent(c.env, c.req.param("id"));
  const folder = `events/${event.id}`;
  const timestamp = Math.floor(Date.now() / 1000);
  // Parameters are signed in alphabetical order; Cloudinary rejects an upload that changes any of them.
  const signature = await sha1Hex(`allowed_formats=${ALLOWED_FORMATS}&folder=${folder}&timestamp=${timestamp}${secret}`);
  return c.json({ cloudName: cloud, apiKey: key, folder, timestamp, allowedFormats: ALLOWED_FORMATS, signature });
});

const bodySchema = z.object({ url: z.url().max(500) });

imageUpload.put("/:id/image", async (c) => {
  const { cloud } = configured(c.env);
  const event = await getEvent(c.env, c.req.param("id"));
  const { url } = parse(bodySchema, await jsonBody(c.req.raw));
  const parsed = new URL(url);
  const prefix = `/${cloud}/image/upload/`;
  const ok =
    parsed.protocol === "https:" &&
    parsed.hostname === "res.cloudinary.com" &&
    parsed.pathname.startsWith(prefix) &&
    parsed.pathname.slice(prefix.length).split("/").slice(-3, -1).join("/") === `events/${event.id}` &&
    !parsed.search &&
    !parsed.hash;
  if (!ok) throw new AppError(400, "INVALID_IMAGE_URL", "Image must be uploaded to this event's Cloudinary folder");
  const [updated] = await drizzle(c.env.DB).update(events).set({ imageKey: url }).where(eq(events.id, event.id)).returning();
  return c.json({ event: toEventDto(updated ?? event) });
});
