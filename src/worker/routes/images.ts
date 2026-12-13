import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { events } from "../db/schema";
import { AppError } from "../errors";
import { type AppEnv, requireRole, requireUser } from "../middleware";
import { getEvent, toEventDto } from "../services/events";

const MAX_BYTES = 2 * 1024 * 1024;

// Raster formats only (no SVG: it can carry script). Magic bytes are checked, not just the header.
const FORMATS = {
  "image/png": { ext: "png", magic: [0x89, 0x50, 0x4e, 0x47] },
  "image/jpeg": { ext: "jpg", magic: [0xff, 0xd8, 0xff] },
  "image/webp": { ext: "webp", magic: [0x52, 0x49, 0x46, 0x46] },
} as const;

export const imageUpload = new Hono<AppEnv>();
imageUpload.put("/:id/image", requireUser, requireRole("admin"), async (c) => {
  const event = await getEvent(c.env, c.req.param("id"));
  const type = (c.req.header("content-type") ?? "").split(";")[0]?.trim() as keyof typeof FORMATS;
  const format = FORMATS[type];
  if (!format) throw new AppError(415, "UNSUPPORTED_IMAGE", "Upload a PNG, JPEG or WebP image");
  const declared = Number(c.req.header("content-length") ?? 0);
  if (declared > MAX_BYTES) throw new AppError(413, "IMAGE_TOO_LARGE", "Images are limited to 2 MB");
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.byteLength > MAX_BYTES) throw new AppError(413, "IMAGE_TOO_LARGE", "Images are limited to 2 MB");
  if (!format.magic.every((b, i) => bytes[i] === b)) throw new AppError(415, "UNSUPPORTED_IMAGE", "File content doesn't match its type");

  const key = `events/${event.id}/${crypto.randomUUID()}.${format.ext}`;
  await c.env.IMAGES.put(key, bytes, { httpMetadata: { contentType: type } });
  const [updated] = await drizzle(c.env.DB).update(events).set({ imageKey: key }).where(eq(events.id, event.id)).returning();
  if (event.imageKey) await c.env.IMAGES.delete(event.imageKey);
  return c.json({ event: toEventDto(updated ?? event) });
});

export const imageServe = new Hono<AppEnv>();
imageServe.get("/*", async (c) => {
  const object = await c.env.IMAGES.get(c.req.path.replace("/api/images/", ""));
  if (!object) throw new AppError(404, "NOT_FOUND", "Image not found");
  return new Response(object.body, {
    headers: {
      "content-type": object.httpMetadata?.contentType ?? "application/octet-stream",
      // Keys are unique per upload, so a cached image can never go stale.
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
});
