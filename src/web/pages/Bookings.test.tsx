import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderAt, sampleEvent } from "../test/render";
import { Bookings } from "./Bookings";

afterEach(() => vi.unstubAllGlobals());

const booking = (over: Record<string, unknown> = {}) => ({
  id: "b1",
  eventId: "e1",
  quantity: 2,
  unitPricePaise: 50_000,
  totalPricePaise: 100_000,
  status: "confirmed",
  bookedAt: new Date().toISOString(),
  cancelledAt: null,
  event: sampleEvent(),
  tickets: [
    { id: "t1", status: "issued", checkedInAt: null, credential: "TKT1.x.y" },
    { id: "t2", status: "issued", checkedInAt: null, credential: "TKT1.x.z" },
  ],
  ...over,
});

describe("My bookings", () => {
  it("offers cancel only where it is allowed", async () => {
    mockApi({
      "GET /api/bookings/me": () => ({
        json: {
          bookings: [
            booking(),
            booking({ id: "b2", status: "cancelled" }),
            booking({ id: "b3", event: sampleEvent({ started: true }) }),
            booking({
              id: "b4",
              tickets: [{ id: "t", status: "checked_in", checkedInAt: new Date().toISOString(), credential: "TKT1.a.b" }],
            }),
          ],
        },
      }),
    });
    renderAt("/bookings", "/bookings", <Bookings />);
    await screen.findAllByText("Sunset Sessions");
    expect(screen.getAllByRole("button", { name: "Cancel booking" })).toHaveLength(1);
  });

  it("cancels only after confirmation, then reflects the result", async () => {
    let cancelled = false;
    const calls = mockApi({
      "GET /api/bookings/me": () => ({ json: { bookings: [booking(cancelled ? { status: "cancelled" } : {})] } }),
      "POST /api/bookings/b1/cancel": () => {
        cancelled = true;
        return { json: { booking: booking({ status: "cancelled" }) } };
      },
    });
    renderAt("/bookings", "/bookings", <Bookings />);
    await userEvent.click(await screen.findByRole("button", { name: "Cancel booking" }));
    expect(calls.some((c) => c.path.endsWith("/cancel"))).toBe(false);
    await userEvent.click(await screen.findByRole("button", { name: "Yes, cancel" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === "/api/bookings/b1/cancel")).toBe(true));
    expect(await screen.findByText("Cancelled")).toBeTruthy();
  });

  it("shows an empty state when there are no bookings", async () => {
    mockApi({ "GET /api/bookings/me": () => ({ json: { bookings: [] } }) });
    renderAt("/bookings", "/bookings", <Bookings />);
    expect(await screen.findByText("No bookings yet")).toBeTruthy();
  });
});
