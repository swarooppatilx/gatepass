import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HOUR, api, createEvent, signUp } from "./helpers";

type Sent = {
  auth: string | null;
  body: { from: string; to: string[]; subject: string; html: string; text: string; attachments?: { filename: string; content: string }[] };
};

/** Stands in for Resend: records each send and answers with `status`. */
function fakeResend(status = 200) {
  const sent: Sent[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (url.hostname !== "api.resend.com") throw new Error(`unexpected fetch ${url}`);
    // Account emails (sent while these tests create their users) are covered in account.test.ts.
    if (/verify your|reset your|already have|password was changed/i.test(JSON.parse(String(init?.body)).subject))
      return Response.json({ id: "email_0" });
    sent.push({ auth: new Headers(init?.headers).get("authorization"), body: JSON.parse(String(init?.body)) });
    return status === 200 ? Response.json({ id: "email_1" }) : Response.json({ message: "nope" }, { status });
  });
  return sent;
}
afterEach(() => vi.restoreAllMocks());

const book = (cookie: string, eventId: string, tickets: number, key: string) =>
  api(`/api/events/${eventId}/book`, { method: "POST", cookie, body: { tickets }, headers: { "idempotency-key": key } });
const settle = () => new Promise((r) => setTimeout(r, 80));

async function setup(name = "Sunset Sessions", extra: Record<string, unknown> = {}) {
  const admin = await signUp("admin");
  const user = await signUp();
  const event = await createEvent(admin.cookie, {
    name,
    startsAt: new Date(Date.now() + 48 * HOUR).toISOString(),
    pricePaise: 50_000,
    ...extra,
  });
  return { user, event };
}

describe("booking emails (Resend)", () => {
  it("sends one confirmation to the booker, with a link and calendar file but no ticket credential", async () => {
    const sent = fakeResend();
    const { user, event } = await setup();
    const res = await book(user.cookie, event.id, 2, "k1");
    expect(res.status).toBe(201);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    const { auth, body } = sent[0] as Sent;
    expect(auth).toBe(`Bearer ${env.RESEND_API_KEY}`);
    expect(body.to).toEqual([user.email]);
    expect(body.from).toBe(env.RESEND_FROM);
    expect(body.subject).toContain("Sunset Sessions");
    expect(body.text).toContain("₹1,000");
    expect(body.text).toContain(`${env.APP_URL}/bookings/${res.json.booking.id}`);
    expect(`${body.text}${body.html}`).not.toContain("TKT1.");
    const ics = atob(body.attachments?.[0]?.content ?? "");
    expect(body.attachments?.[0]?.filename).toBe("event.ics");
    expect(ics).toContain("SUMMARY:Sunset Sessions");
  });

  it("does not email again when the same booking request is retried", async () => {
    const sent = fakeResend();
    const { user, event } = await setup();
    expect((await book(user.cookie, event.id, 1, "same")).status).toBe(201);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect((await book(user.cookie, event.id, 1, "same")).status).toBe(200);
    await settle();
    expect(sent).toHaveLength(1);
  });

  it("sends nothing for a rejected booking", async () => {
    const sent = fakeResend();
    const { user, event } = await setup("Tiny Show", { totalSeats: 1 });
    expect((await book(user.cookie, event.id, 2, "big")).status).toBe(409);
    await settle();
    expect(sent).toHaveLength(0);
  });

  it("books successfully even when Resend errors or is unreachable", async () => {
    const { user, event } = await setup();
    fakeResend(500);
    expect((await book(user.cookie, event.id, 1, "a")).status).toBe(201);
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"));
    expect((await book(user.cookie, event.id, 1, "b")).status).toBe(201);
    await settle();
    expect((await api(`/api/events/${event.id}`)).json.event.availableSeats).toBe(98);
  });

  it("sends no email when no API key is configured", async () => {
    const sent = fakeResend();
    const { user, event } = await setup();
    const e = env as { RESEND_API_KEY: string };
    const saved = e.RESEND_API_KEY;
    e.RESEND_API_KEY = "";
    try {
      expect((await book(user.cookie, event.id, 1, "nokey")).status).toBe(201);
      await settle();
      expect(sent).toHaveLength(0);
    } finally {
      e.RESEND_API_KEY = saved;
    }
  });

  it("escapes event details in the HTML body", async () => {
    const sent = fakeResend();
    const { user, event } = await setup(`<script>alert(1)</script> Night`);
    await book(user.cookie, event.id, 1, "xss");
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body.html).not.toContain("<script>");
    expect(sent[0]?.body.html).toContain("&lt;script&gt;");
  });

  it("emails once when a booking is cancelled, and not on a second attempt", async () => {
    const sent = fakeResend();
    const { user, event } = await setup();
    const booked = await book(user.cookie, event.id, 1, "c1");
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    const id = booked.json.booking.id;
    expect((await api(`/api/bookings/${id}/cancel`, { method: "POST", cookie: user.cookie })).status).toBe(200);
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]?.body.subject).toMatch(/cancel/i);
    expect(sent[1]?.body.to).toEqual([user.email]);
    expect((await api(`/api/bookings/${id}/cancel`, { method: "POST", cookie: user.cookie })).status).toBe(409);
    await settle();
    expect(sent).toHaveLength(2);
  });
});
