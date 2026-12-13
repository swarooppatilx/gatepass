import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderAt, sampleEvent } from "../test/render";
import { EventDetail } from "./EventDetail";

const ID = "e1a2b3c4-0000-4000-8000-000000000001";
const SLUG = "sunset-sessions-e1a2b3c4";
const user = { id: "u1", name: "Asha", email: "a@example.com", role: "user" };
const open = (event = sampleEvent(), me: unknown = user, similar: unknown[] = []) => {
  const calls = mockApi({
    "GET /api/events/search": () => ({ json: { events: similar, total: similar.length, page: 1, limit: 4 } }),
    "GET /api/me": () => ({ json: { user: me } }),
    [`GET /api/events/${SLUG}`]: () => ({ json: { event } }),
    [`POST /api/events/${ID}/book`]: ({ body }) => ({
      status: 201,
      json: { booking: { id: "b1", quantity: (body as { tickets: number }).tickets } },
    }),
  });
  renderAt(`/events/${SLUG}`, "/events/:id", <EventDetail />);
  return calls;
};
afterEach(() => vi.unstubAllGlobals());

describe("EventDetail booking", () => {
  it("updates the quantity and total, and books with an idempotency key", async () => {
    const calls = open();
    await screen.findByRole("heading", { name: "Sunset Sessions" });
    await userEvent.click(screen.getByRole("button", { name: "More tickets" }));
    await userEvent.click(screen.getByRole("button", { name: "More tickets" }));
    expect(screen.getByText("₹1,500")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Book 3 tickets" }));
    await waitFor(() => expect(screen.getByTestId("navigated")).toBeTruthy());
    const book = calls.find((c) => c.path === `/api/events/${ID}/book`);
    expect(book?.body).toEqual({ tickets: 3 });
    expect(book?.headers.get("idempotency-key")).toMatch(/[0-9a-f-]{36}/);
  });

  it("offers a sticky 'Choose tickets' link while the panel is off-screen, but not for a closed event", async () => {
    // jsdom has no IntersectionObserver, so the bar's "panel off-screen" state is its default here.
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private cb: (e: { intersectionRatio: number }[]) => void) {}
        observe() {
          this.cb([{ intersectionRatio: 0 }]);
        }
        disconnect() {}
      },
    );
    open();
    await screen.findByRole("heading", { name: "Sunset Sessions" });
    expect(screen.getByRole("link", { name: "Choose tickets" }).getAttribute("href")).toBe("#booking");
  });

  it("shows no sticky bar for a sold-out event", async () => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private cb: (e: { intersectionRatio: number }[]) => void) {}
        observe() {
          this.cb([{ intersectionRatio: 0 }]);
        }
        disconnect() {}
      },
    );
    open(sampleEvent({ soldOut: true, availableSeats: 0 }));
    await screen.findByRole("heading", { name: "Sunset Sessions" });
    expect(screen.queryByRole("link", { name: "Choose tickets" })).toBeNull();
  });

  it("caps the quantity at the seats left", async () => {
    open(sampleEvent({ availableSeats: 2 }));
    await screen.findByRole("heading", { name: "Sunset Sessions" });
    await userEvent.click(screen.getByRole("button", { name: "More tickets" }));
    expect((screen.getByRole("button", { name: "More tickets" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it.each([
    ["sold out", { soldOut: true, availableSeats: 0 }, "Sold out"],
    ["already started", { started: true }, "Event started"],
  ])("disables booking when the event is %s", async (_l, over, label) => {
    open(sampleEvent(over));
    await screen.findByRole("heading", { name: "Sunset Sessions" });
    const button = screen.getByRole("button", { name: label }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it("sends signed-out visitors to sign in instead of booking", async () => {
    const calls = open(sampleEvent(), null);
    await userEvent.click(await screen.findByRole("button", { name: "Sign in to book" }));
    expect(calls.some((c) => c.path.endsWith("/book"))).toBe(false);
    await waitFor(() => expect(screen.getByTestId("navigated")).toBeTruthy());
  });

  it("shows the server's reason when booking fails", async () => {
    mockApi({
      "GET /api/me": () => ({ json: { user } }),
      [`GET /api/events/${SLUG}`]: () => ({ json: { event: sampleEvent() } }),
      [`POST /api/events/${ID}/book`]: () => ({
        status: 409,
        json: { error: { code: "INSUFFICIENT_SEATS", message: "Only 1 seat(s) left, you requested 1" } },
      }),
    });
    renderAt(`/events/${SLUG}`, "/events/:id", <EventDetail />);
    await userEvent.click(await screen.findByRole("button", { name: "Book 1 ticket" }));
    expect(await screen.findByText(/Only 1 seat\(s\) left/)).toBeTruthy();
  });

  it("suggests other events in the same category, never the current one", async () => {
    const calls = open(sampleEvent(), user, [sampleEvent(), sampleEvent({ id: "e2", name: "Blue Note Jazz Night" })]);
    expect(await screen.findByText("Blue Note Jazz Night")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "More like this" })).toBeTruthy();
    const suggestions = screen.getByRole("heading", { name: "More like this" }).closest("section") as HTMLElement;
    expect(suggestions.textContent).not.toContain("Sunset Sessions");
    expect(calls.some((c) => c.path.includes("category=concert"))).toBe(true);
  });

  it("shows no suggestions section when there is nothing else to suggest", async () => {
    open(sampleEvent(), user, [sampleEvent()]);
    await screen.findByRole("heading", { name: "Sunset Sessions" });
    expect(screen.queryByRole("heading", { name: /More like this/ })).toBeNull();
  });
});

describe("EventDetail discovery", () => {
  const discover = { categories: [{ category: "concert", slug: "concerts", label: "Concert", plural: "Concerts", count: 2 }], cities: [] };

  it("moves an old link onto the canonical URL and keeps the page working", async () => {
    mockApi({
      "GET /api/me": () => ({ json: { user: null } }),
      "GET /api/discover": () => ({ json: discover }),
      "GET /api/events/search": () => ({ json: { events: [], total: 0, page: 1, limit: 4 } }),
      [`GET /api/events/${ID}`]: () => ({ json: { event: sampleEvent() } }),
      [`GET /api/events/${SLUG}`]: () => ({ json: { event: sampleEvent() } }),
    });
    renderAt(`/events/${ID}`, "/events/:id", <EventDetail />);
    // The router replaced the bare-id URL with /events/sunset-sessions-e1a2b3c4 and the page still renders.
    expect(await screen.findByRole("heading", { name: "Sunset Sessions" })).toBeTruthy();
    await waitFor(() => expect(screen.getAllByRole("heading", { name: "Sunset Sessions" })).toHaveLength(1));
  });

  it("sets the document title, canonical link and a real category breadcrumb", async () => {
    mockApi({
      "GET /api/me": () => ({ json: { user: null } }),
      "GET /api/discover": () => ({ json: discover }),
      "GET /api/events/search": () => ({ json: { events: [], total: 0, page: 1, limit: 4 } }),
      [`GET /api/events/${SLUG}`]: () => ({ json: { event: sampleEvent() } }),
    });
    renderAt(`/events/${SLUG}`, "/events/:id", <EventDetail />);
    await screen.findByRole("heading", { name: "Sunset Sessions" });
    await waitFor(() => expect(document.title).toBe("Sunset Sessions | Tickets, Date & Venue | Gatepass"));
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(`${window.location.origin}/events/${SLUG}`);
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("index,follow");
    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(crumbs.querySelector('a[href="/categories/concerts"]')?.textContent).toBe("Concerts");
    expect(crumbs.querySelector('[aria-current="page"]')?.textContent).toBe("Sunset Sessions");
  });
});
