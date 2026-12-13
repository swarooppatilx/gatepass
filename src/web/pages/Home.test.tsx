import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderAt, sampleEvent } from "../test/render";
import { Home } from "./Home";

afterEach(() => vi.unstubAllGlobals());

const page = (events: unknown[] = [sampleEvent()]) => ({ json: { events, total: events.length, page: 1, limit: 9 } });

describe("Home discovery", () => {
  it("lists events with sample labels and availability states", async () => {
    mockApi({
      "GET /api/me": () => ({ json: { user: null } }),
      "GET /api/events/search": () =>
        page([
          sampleEvent({ isSeed: true }),
          sampleEvent({ id: "e2", name: "Sold Show", soldOut: true, availableSeats: 0 }),
          sampleEvent({ id: "e3", name: "Few Left", availableSeats: 4 }),
        ]),
    });
    renderAt("/", "/", <Home />);
    expect(await screen.findByText("Sunset Sessions")).toBeTruthy();
    expect(screen.getByText("Sample")).toBeTruthy();
    expect(screen.getByText("Sold out")).toBeTruthy();
    expect(screen.getByText("4 left")).toBeTruthy();
  });

  it("sends the search text and category to the API (server-side filtering)", async () => {
    const calls = mockApi({ "GET /api/me": () => ({ json: { user: null } }), "GET /api/events/search": () => page() });
    renderAt("/", "/", <Home />);
    await screen.findByText("Sunset Sessions");
    await userEvent.type(screen.getByLabelText("Search events"), "jazz");
    await waitFor(() => expect(calls.some((c) => c.path.includes("q=jazz"))).toBe(true));
    await userEvent.click(screen.getByRole("tab", { name: "Sports" }));
    await waitFor(() => expect(calls.some((c) => c.path.includes("category=sports"))).toBe(true));
  });

  it("shows an empty state with a way to clear filters", async () => {
    mockApi({ "GET /api/me": () => ({ json: { user: null } }), "GET /api/events/search": () => page([]) });
    renderAt("/?q=zzz", "/", <Home />);
    expect(await screen.findByText("No events match your filters")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Clear filters" }).length).toBeGreaterThan(0);
  });

  it("shows an error state with retry when the API fails", async () => {
    mockApi({
      "GET /api/me": () => ({ json: { user: null } }),
      "GET /api/events/search": () => ({ status: 500, json: { error: { code: "INTERNAL", message: "boom" } } }),
    });
    renderAt("/", "/", <Home />);
    expect(await screen.findByText("Couldn't load events")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });
});
