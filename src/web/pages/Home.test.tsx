import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderAt, sampleEvent } from "../test/render";
import { Home } from "./Home";

afterEach(() => vi.unstubAllGlobals());

const page = (events: unknown[] = [sampleEvent()]) => ({ json: { events, total: events.length, page: 1, limit: 9 } });

describe("Home discovery", () => {
  it("shows active filters as removable chips that update the URL-backed results", async () => {
    mockApi({
      "GET /api/me": () => ({ json: { user: null } }),
      "GET /api/events/search": () => page(),
    });
    renderAt("/?category=concert&price=free", "/", <Home />);
    const chips = await screen.findByRole("list", { name: "Active filters" });
    expect(chips.textContent).toContain("Free");
    await userEvent.click(screen.getByRole("button", { name: "Remove filter: Free" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Remove filter: Free" })).toBeNull());
    expect(screen.getByRole("button", { name: /Remove filter: Concert/ })).toBeTruthy();
  });

  it("suggests matching events while typing, supports the keyboard, and clears in one action", async () => {
    mockApi({
      "GET /api/me": () => ({ json: { user: null } }),
      "GET /api/events/search": ({ url }) =>
        url.search.includes("q=sun") ? page([sampleEvent({ name: "Sunset Sessions", venue: "Phoenix Grounds" })]) : page(),
    });
    renderAt("/", "/", <Home />);
    const box = await screen.findByRole("combobox", { name: "Search events" });
    await userEvent.type(box, "sun");
    const option = await screen.findByRole("option", {}, { timeout: 3000 });
    expect(option.textContent).toContain("Sunset Sessions");
    await userEvent.keyboard("{Escape}");
    expect(box.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(screen.getByRole("button", { name: "Clear search" }));
    await waitFor(() => expect((box as HTMLInputElement).value).toBe(""));
  });

  it("offers the busiest cities as links under the search, and none when there are no cities", async () => {
    const cities = ["Bengaluru", "Mumbai", "Chennai", "Delhi", "Goa", "Pune"].map((name, i) => ({
      name,
      slug: name.toLowerCase(),
      count: 6 - i,
    }));
    mockApi({
      "GET /api/me": () => ({ json: { user: null } }),
      "GET /api/events/search": () => page(),
      "GET /api/discover": () => ({ json: { categories: [], cities } }),
    });
    renderAt("/", "/", <Home />);
    const nav = await screen.findByRole("navigation", { name: "Popular cities" });
    const links = Array.from(nav.querySelectorAll("a")).map((a) => [a.textContent, a.getAttribute("href")]);
    expect(links).toEqual([
      ["Bengaluru", "/cities/bengaluru"],
      ["Mumbai", "/cities/mumbai"],
      ["Chennai", "/cities/chennai"],
      ["Delhi", "/cities/delhi"],
      ["Goa", "/cities/goa"],
    ]);
  });

  it("shows no city shortcuts when no city has upcoming events", async () => {
    mockApi({
      "GET /api/me": () => ({ json: { user: null } }),
      "GET /api/events/search": () => page(),
      "GET /api/discover": () => ({ json: { categories: [], cities: [] } }),
    });
    renderAt("/", "/", <Home />);
    await screen.findAllByText("Sunset Sessions");
    expect(screen.queryByRole("navigation", { name: "Popular cities" })).toBeNull();
  });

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
    // The soonest bookable event is featured in the hero as well as listed.
    expect(await screen.findAllByText("Sunset Sessions")).toHaveLength(2);
    expect(screen.getByText("Next up")).toBeTruthy();
    expect(screen.getAllByText("Sample").length).toBeGreaterThan(0);
    expect(screen.getByText("Sold out")).toBeTruthy();
    expect(screen.getByText("4 left")).toBeTruthy();
  });

  it("sends the search text and category to the API (server-side filtering)", async () => {
    const calls = mockApi({ "GET /api/me": () => ({ json: { user: null } }), "GET /api/events/search": () => page() });
    renderAt("/", "/", <Home />);
    await screen.findAllByText("Sunset Sessions");
    await userEvent.type(screen.getByLabelText("Search events"), "jazz");
    await waitFor(() => expect(calls.some((c) => c.path.includes("q=jazz"))).toBe(true));
    await userEvent.click(screen.getByRole("tab", { name: "Sports" }));
    await waitFor(() => expect(calls.some((c) => c.path.includes("category=sports"))).toBe(true));
  });

  it("drops the Next up banner while filters are active", async () => {
    mockApi({ "GET /api/me": () => ({ json: { user: null } }), "GET /api/events/search": () => page() });
    renderAt("/?category=concert", "/", <Home />);
    expect(await screen.findByText("Sunset Sessions")).toBeTruthy();
    expect(screen.queryByText("Next up")).toBeNull();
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
