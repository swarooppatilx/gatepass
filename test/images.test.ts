import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, createEvent, signUp } from "./helpers";

const sha1 = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s)))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

type Asset = { public_id: string; secure_url: string; bytes: number; format: string; resource_type: string; type: string };
const asset = (eventId: string, over: Partial<Asset> = {}): Asset => ({
  public_id: `events/${eventId}/pic1`,
  secure_url: `https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME}/image/upload/v1/events/${eventId}/pic1.jpg`,
  bytes: 200_000,
  format: "jpg",
  resource_type: "image",
  type: "upload",
  ...over,
});

/** Stands in for Cloudinary's Admin API: serves `assets` on GET, records destroy calls. */
function fakeCloudinary(assets: Record<string, Asset>) {
  const destroyed: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (url.hostname !== "api.cloudinary.com") throw new Error(`unexpected fetch ${url}`);
    if (init?.method === "POST" && url.pathname.endsWith("/image/destroy")) {
      destroyed.push(String((init.body as FormData).get("public_id")));
      return Response.json({ result: "ok" });
    }
    const id = decodeURIComponent(url.pathname.split("/resources/image/upload/")[1] ?? "");
    const found = assets[id];
    return found ? Response.json(found) : Response.json({ error: { message: "not found" } }, { status: 404 });
  });
  return { destroyed };
}
afterEach(() => vi.restoreAllMocks());

const attach = (cookie: string, eventId: string, publicId: string) =>
  api(`/api/events/${eventId}/image`, { method: "PUT", cookie, body: { publicId } });

describe("event images (Cloudinary)", () => {
  it("signs upload parameters server-side for admins, scoped to the event folder", async () => {
    const admin = await signUp("admin");
    const event = await createEvent(admin.cookie);
    const res = await api(`/api/events/${event.id}/image/signature`, { method: "POST", cookie: admin.cookie });
    expect(res.status).toBe(200);
    const s = res.json;
    expect(s).toMatchObject({ cloudName: env.CLOUDINARY_CLOUD_NAME, apiKey: env.CLOUDINARY_API_KEY, folder: `events/${event.id}` });
    expect(s.signature).toBe(
      await sha1(`allowed_formats=jpg,png,webp&folder=events/${event.id}&timestamp=${s.timestamp}${env.CLOUDINARY_API_SECRET}`),
    );
    expect(JSON.stringify(s)).not.toContain(env.CLOUDINARY_API_SECRET);
  });

  it("only admins can request signatures or attach images", async () => {
    const admin = await signUp("admin");
    const user = await signUp();
    const event = await createEvent(admin.cookie);
    expect((await api(`/api/events/${event.id}/image/signature`, { method: "POST" })).status).toBe(401);
    expect((await api(`/api/events/${event.id}/image/signature`, { method: "POST", cookie: user.cookie })).status).toBe(403);
    expect((await attach(user.cookie, event.id, `events/${event.id}/pic1`)).status).toBe(403);
  });

  it("verifies the asset with Cloudinary and stores the id and Cloudinary's own secure URL", async () => {
    const admin = await signUp("admin");
    const event = await createEvent(admin.cookie);
    const a = asset(event.id);
    fakeCloudinary({ [a.public_id]: a });
    const res = await attach(admin.cookie, event.id, a.public_id);
    expect(res.status).toBe(200);
    expect(res.json.event.imageUrl).toBe(a.secure_url);
    const row = await env.DB.prepare("SELECT image_key, image_url FROM events WHERE id = ?").bind(event.id).first();
    expect(row).toEqual({ image_key: a.public_id, image_url: a.secure_url });
  });

  it.each([
    ["another event's folder", (id: string) => ({ publicId: "events/other-event/pic1", a: asset("other-event"), id })],
    ["an oversized file", (id: string) => ({ publicId: `events/${id}/pic1`, a: asset(id, { bytes: 6 * 1024 * 1024 }), id })],
    ["a disallowed format", (id: string) => ({ publicId: `events/${id}/pic1`, a: asset(id, { format: "gif" }), id })],
    ["a non-image resource", (id: string) => ({ publicId: `events/${id}/pic1`, a: asset(id, { resource_type: "video" }), id })],
  ])("rejects %s and deletes the offending asset", async (_label, make) => {
    const admin = await signUp("admin");
    const event = await createEvent(admin.cookie);
    const { publicId, a } = make(event.id);
    const { destroyed } = fakeCloudinary({ [publicId]: a });
    expect((await attach(admin.cookie, event.id, publicId)).status).toBe(400);
    expect((await api(`/api/events/${event.id}`)).json.event.imageUrl).toBeNull();
    if (publicId.startsWith(`events/${event.id}/`)) expect(destroyed).toContain(publicId);
  });

  it("rejects an id that Cloudinary does not know", async () => {
    const admin = await signUp("admin");
    const event = await createEvent(admin.cookie);
    fakeCloudinary({});
    expect((await attach(admin.cookie, event.id, `events/${event.id}/ghost`)).status).toBe(400);
  });

  it("replacing an image deletes the previous asset; deleting the event deletes its image", async () => {
    const admin = await signUp("admin");
    const event = await createEvent(admin.cookie);
    const first = asset(event.id);
    const second = asset(event.id, { public_id: `events/${event.id}/pic2`, secure_url: first.secure_url.replace("pic1", "pic2") });
    const { destroyed } = fakeCloudinary({ [first.public_id]: first, [second.public_id]: second });
    await attach(admin.cookie, event.id, first.public_id);
    await attach(admin.cookie, event.id, second.public_id);
    expect(destroyed).toEqual([first.public_id]);
    expect((await api(`/api/events/${event.id}`, { method: "DELETE", cookie: admin.cookie })).status).toBe(204);
    expect(destroyed).toEqual([first.public_id, second.public_id]);
  });

  it("a Cloudinary outage never blocks booking-critical event operations", async () => {
    const admin = await signUp("admin");
    const event = await createEvent(admin.cookie);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("cloudinary down"));
    expect((await attach(admin.cookie, event.id, `events/${event.id}/pic1`)).status).toBe(502);
    expect((await api(`/api/events/${event.id}`)).status).toBe(200);
  });

  it("reports 503 when Cloudinary is not configured", async () => {
    const admin = await signUp("admin");
    const event = await createEvent(admin.cookie);
    const e = env as { CLOUDINARY_API_SECRET: string };
    const saved = e.CLOUDINARY_API_SECRET;
    e.CLOUDINARY_API_SECRET = "";
    try {
      expect((await api(`/api/events/${event.id}/image/signature`, { method: "POST", cookie: admin.cookie })).status).toBe(503);
    } finally {
      e.CLOUDINARY_API_SECRET = saved;
    }
  });
});
