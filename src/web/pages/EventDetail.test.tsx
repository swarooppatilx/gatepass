import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderAt, sampleEvent } from "../test/render";
import { EventDetail } from "./EventDetail";

const user = { id: "u1", name: "Asha", email: "a@example.com", role: "user" };
const open = (event = sampleEvent(), me: unknown = user, similar: unknown[] = []) => {
  const calls = mockApi({
    "GET /api/events/search": () => ({ json: { events: similar, total: similar.length, page: 1, limit: 4 } }),
    "GET /api/me": () => ({ json: { user: me } }),
    "GET /api/events/e1": () => ({ json: { event } }),
    "POST /api/events/e1/book": ({ body }) => ({
      status: 201,
      json: { booking: { id: "b1", quantity: (body as { tickets: number }).tickets } },
    }),
  });
  renderAt("/events/e1", "/events/:id", <EventDetail />);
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
    const book = calls.find((c) => c.path === "/api/events/e1/book");
    expect(book?.body).toEqual({ tickets: 3 });
    expect(book?.headers.get("idempotency-key")).toMatch(/[0-9a-f-]{36}/);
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
      "GET /api/events/e1": () => ({ json: { event: sampleEvent() } }),
      "POST /api/events/e1/book": () => ({
        status: 409,
        json: { error: { code: "INSUFFICIENT_SEATS", message: "Only 1 seat(s) left, you requested 1" } },
      }),
    });
    renderAt("/events/e1", "/events/:id", <EventDetail />);
    await userEvent.click(await screen.findByRole("button", { name: "Book 1 ticket" }));
    expect(await screen.findByText(/Only 1 seat\(s\) left/)).toBeTruthy();
  });

  it("suggests other events in the same category, never the current one", async () => {
    const calls = open(sampleEvent(), user, [sampleEvent(), sampleEvent({ id: "e2", name: "Blue Note Jazz Night" })]);
    expect(await screen.findByText("Blue Note Jazz Night")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "More like this" })).toBeTruthy();
    expect(screen.getAllByText("Sunset Sessions")).toHaveLength(1);
    expect(calls.some((c) => c.path.includes("category=concert"))).toBe(true);
  });

  it("shows no suggestions section when there is nothing else to suggest", async () => {
    open(sampleEvent(), user, [sampleEvent()]);
    await screen.findByRole("heading", { name: "Sunset Sessions" });
    expect(screen.queryByRole("heading", { name: /More like this/ })).toBeNull();
  });
});
