import { describe, expect, it } from "vitest";
import { exports } from "cloudflare:workers";
import { ORIGIN, api, createEvent, signUp } from "./helpers";

// 1x1 transparent PNG
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));

const upload = (eventId: string, cookie: string | undefined, body: BodyInit, type = "image/png") =>
  exports.default.fetch(new Request(new URL(`/api/events/${eventId}/image`, ORIGIN), { method: "PUT", body, headers: { "content-type": type, origin: ORIGIN, ...(cookie ? { cookie } : {}) } }));

describe("event images (R2)", () => {
  it("lets an admin upload an image and serves it publicly with long-lived caching", async () => {
    const admin = await signUp("admin");
    const event = await createEvent(admin.cookie);
    const res = await upload(event.id, admin.cookie, PNG);
    expect(res.status).toBe(200);
    const { event: updated } = (await res.json()) as { event: { imageUrl: string } };
    expect(updated.imageUrl).toMatch(/^\/api\/images\/events\//);
    const img = await exports.default.fetch(new Request(new URL(updated.imageUrl, ORIGIN)));
    expect(img.status).toBe(200);
    expect(img.headers.get("content-type")).toBe("image/png");
    expect(img.headers.get("cache-control")).toContain("immutable");
    expect(new Uint8Array(await img.arrayBuffer())).toEqual(PNG);
  });

  it("rejects non-admins, wrong types, spoofed content and oversize files", async () => {
    const admin = await signUp("admin");
    const user = await signUp();
    const event = await createEvent(admin.cookie);
    expect((await upload(event.id, undefined, PNG)).status).toBe(401);
    expect((await upload(event.id, user.cookie, PNG)).status).toBe(403);
    expect((await upload(event.id, admin.cookie, PNG, "image/svg+xml")).status).toBe(415);
    expect((await upload(event.id, admin.cookie, new TextEncoder().encode("<script>alert(1)</script>"))).status).toBe(415);
    expect((await upload(event.id, admin.cookie, new Uint8Array(2 * 1024 * 1024 + 1))).status).toBe(413);
  });

  it("404s for missing images and events", async () => {
    const admin = await signUp("admin");
    expect((await upload("missing", admin.cookie, PNG)).status).toBe(404);
    expect((await api("/api/images/events/none/x.png")).status).toBe(404);
  });
});
