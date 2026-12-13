import { AppError } from "../errors";

/** Cloudinary is the only external service. Everything here is optional to booking and fails in isolation. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_FORMATS = ["jpg", "png", "webp"] as const;

export type CloudinaryAsset = { public_id: string; secure_url: string; bytes: number; format: string; resource_type: string; type: string };

export function cloudinaryConfig(env: Env) {
  if (!env.CLOUDINARY_API_SECRET || !env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY) {
    throw new AppError(503, "IMAGES_UNAVAILABLE", "Image uploads are not configured");
  }
  return { cloud: env.CLOUDINARY_CLOUD_NAME, key: env.CLOUDINARY_API_KEY, secret: env.CLOUDINARY_API_SECRET };
}

export async function sha1Hex(text: string) {
  // Cloudinary's upload signature scheme mandates SHA-1.
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const unavailable = () => new AppError(502, "IMAGE_SERVICE_UNAVAILABLE", "The image service is unavailable. Try again later.");

/** Asks Cloudinary (Admin API) what was really uploaded; null when no such asset exists. */
export async function fetchAsset(env: Env, publicId: string): Promise<CloudinaryAsset | null> {
  const { cloud, key, secret } = cloudinaryConfig(env);
  const path = publicId.split("/").map(encodeURIComponent).join("/");
  let res: Response;
  try {
    res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/resources/image/upload/${path}`, {
      headers: { authorization: `Basic ${btoa(`${key}:${secret}`)}` },
    });
  } catch {
    throw unavailable();
  }
  if (res.status === 404) return null;
  if (!res.ok) throw unavailable();
  return (await res.json()) as CloudinaryAsset;
}

/** Best-effort cleanup: a failure leaves an orphaned image, never a failed request. */
export async function destroyAsset(env: Env, publicId: string): Promise<void> {
  if (!env.CLOUDINARY_API_SECRET || !env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY) return;
  const timestamp = Math.floor(Date.now() / 1000);
  const form = new FormData();
  form.set("public_id", publicId);
  form.set("api_key", env.CLOUDINARY_API_KEY);
  form.set("timestamp", String(timestamp));
  form.set("signature", await sha1Hex(`public_id=${publicId}&timestamp=${timestamp}${env.CLOUDINARY_API_SECRET}`));
  try {
    const res = await fetch(`https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/destroy`, { method: "POST", body: form });
    if (!res.ok) console.warn("cloudinary destroy failed", res.status);
  } catch {
    console.warn("cloudinary destroy unreachable");
  }
}
