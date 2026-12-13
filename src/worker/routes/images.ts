import { Hono } from "hono";
import { z } from "zod";
import { AppError } from "../errors";
import { type AppEnv, requireRole, requireUser } from "../middleware";
import { limit } from "../rate-limit";
import { ALLOWED_IMAGE_FORMATS, MAX_IMAGE_BYTES, cloudinaryConfig, destroyAsset, fetchAsset, sha1Hex } from "../services/cloudinary";
import { getEvent, setEventImage, toEventDto } from "../services/events";
import { jsonBody, parse } from "../validate";

/*
 * The browser uploads straight to Cloudinary with parameters this Worker signs (the API secret never leaves
 * the Worker). It then reports only the asset id; the Worker asks Cloudinary what was really uploaded and
 * validates that, rather than trusting anything the client says about the file.
 */
export const imageUpload = new Hono<AppEnv>();
imageUpload.use("/:id/image/*", requireUser, requireRole("admin"), limit("image", 30, 60));
imageUpload.use("/:id/image", requireUser, requireRole("admin"));

imageUpload.post("/:id/image/signature", async (c) => {
  const { cloud, key, secret } = cloudinaryConfig(c.env);
  const event = await getEvent(c.env, c.req.param("id"));
  const folder = `events/${event.id}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const allowedFormats = ALLOWED_IMAGE_FORMATS.join(",");
  // Parameters are signed in alphabetical order; Cloudinary rejects an upload that changes any of them.
  const signature = await sha1Hex(`allowed_formats=${allowedFormats}&folder=${folder}&timestamp=${timestamp}${secret}`);
  return c.json({ cloudName: cloud, apiKey: key, folder, timestamp, allowedFormats, signature });
});

const bodySchema = z.object({ publicId: z.string().min(1).max(200) });

imageUpload.put("/:id/image", async (c) => {
  const { cloud } = cloudinaryConfig(c.env);
  const event = await getEvent(c.env, c.req.param("id"));
  const { publicId } = parse(bodySchema, await jsonBody(c.req.raw));
  const invalid = (why: string) => new AppError(400, "INVALID_IMAGE", why);

  // Only assets inside this event's own folder may be attached (and so deleted by us).
  if (!publicId.startsWith(`events/${event.id}/`)) throw invalid("Image must be uploaded to this event's folder");
  const asset = await fetchAsset(c.env, publicId);
  if (!asset) throw invalid("Image not found. Upload it first.");

  const problem =
    asset.resource_type !== "image" || asset.type !== "upload"
      ? "Only image uploads are accepted"
      : !(ALLOWED_IMAGE_FORMATS as readonly string[]).includes(asset.format)
        ? "Use a JPEG, PNG or WebP image"
        : asset.bytes > MAX_IMAGE_BYTES
          ? "Images are limited to 5 MB"
          : !asset.secure_url.startsWith(`https://res.cloudinary.com/${cloud}/`)
            ? "Unexpected image location"
            : null;
  if (problem) {
    await destroyAsset(c.env, publicId);
    throw invalid(problem);
  }

  const { event: updated, previousKey } = await setEventImage(c.env, event.id, { key: asset.public_id, url: asset.secure_url });
  if (previousKey && previousKey !== asset.public_id) await destroyAsset(c.env, previousKey);
  return c.json({ event: toEventDto(updated) });
});
