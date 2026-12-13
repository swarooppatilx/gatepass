import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { api, createEvent, signUp } from "./helpers";

const sha1 = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s)))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
const cdn = (eventId: string, file = "poster.jpg") =>
  `https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME}/image/upload/v1/events/${eventId}/${file}`;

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

  it("only admins can request signatures or set images", async () => {
    const admin = await signUp("admin");
    const user = await signUp();
    const event = await createEvent(admin.cookie);
    expect((await api(`/api/events/${event.id}/image/signature`, { method: "POST" })).status).toBe(401);
    expect((await api(`/api/events/${event.id}/image/signature`, { method: "POST", cookie: user.cookie })).status).toBe(403);
    expect((await api(`/api/events/${event.id}/image`, { method: "PUT", cookie: user.cookie, body: { url: cdn(event.id) } })).status).toBe(
      403,
    );
  });

  it("stores a Cloudinary URL from the event's own folder and exposes it as imageUrl", async () => {
    const admin = await signUp("admin");
    const event = await createEvent(admin.cookie);
    const res = await api(`/api/events/${event.id}/image`, { method: "PUT", cookie: admin.cookie, body: { url: cdn(event.id) } });
    expect(res.status).toBe(200);
    expect(res.json.event.imageUrl).toBe(cdn(event.id));
    expect((await api(`/api/events/${event.id}`)).json.event.imageUrl).toBe(cdn(event.id));
  });

  it.each([
    ["another host", () => "https://evil.example/events/X/a.jpg"],
    ["http", (id: string) => cdn(id).replace("https", "http")],
    ["another cloud", (id: string) => cdn(id).replace(env.CLOUDINARY_CLOUD_NAME, "someone-else")],
    ["another event's folder", () => cdn("other-event")],
    [
      "host smuggling",
      (id: string) => `https://res.cloudinary.com.evil.example/${env.CLOUDINARY_CLOUD_NAME}/image/upload/events/${id}/a.jpg`,
    ],
  ])("rejects an image URL from %s", async (_l, make) => {
    const admin = await signUp("admin");
    const event = await createEvent(admin.cookie);
    expect(
      (await api(`/api/events/${event.id}/image`, { method: "PUT", cookie: admin.cookie, body: { url: make(event.id) } })).status,
    ).toBe(400);
  });

  it("reports 503 when Cloudinary is not configured", async () => {
    const admin = await signUp("admin");
    const event = await createEvent(admin.cookie);
    const saved = env.CLOUDINARY_API_SECRET;
    (env as { CLOUDINARY_API_SECRET: string }).CLOUDINARY_API_SECRET = "";
    try {
      expect((await api(`/api/events/${event.id}/image/signature`, { method: "POST", cookie: admin.cookie })).status).toBe(503);
    } finally {
      (env as { CLOUDINARY_API_SECRET: string }).CLOUDINARY_API_SECRET = saved;
    }
  });
});
