import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderAt, sampleEvent } from "../test/render";
import { CategoryPage, CityPage } from "./Landing";

afterEach(() => vi.unstubAllGlobals());

const page = (events: unknown[]) => ({ json: { events, total: events.length, page: 1, limit: 24 } });

describe("category and city pages", () => {
  it("lists a category's events with links to their canonical URLs, and indexes the page", async () => {
    const calls = mockApi({ "GET /api/events/search": () => page([sampleEvent()]) });
    renderAt("/categories/concerts", "/categories/:slug", <CategoryPage />);
    expect(await screen.findByRole("heading", { level: 1, name: "Concerts" })).toBeTruthy();
    const link = (await screen.findByRole("link", { name: /Sunset Sessions/ })) as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/events/sunset-sessions-e1a2b3c4");
    expect(calls.find((c) => c.path.includes("category=concert"))).toBeTruthy();
    expect(document.title).toContain("Concerts");
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("index,follow");
  });

  it("says so, and stays out of the index, for a category that does not exist", async () => {
    mockApi({});
    renderAt("/categories/nonsense", "/categories/:slug", <CategoryPage />);
    expect(await screen.findByText("Category not found")).toBeTruthy();
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex,nofollow");
  });

  it("builds a city page from the cities that actually have events", async () => {
    mockApi({
      "GET /api/discover": () => ({ json: { categories: [], cities: [{ name: "Pune", slug: "pune", count: 1 }] } }),
      "GET /api/events/search": () => page([sampleEvent({ city: "Pune" })]),
    });
    renderAt("/cities/pune", "/cities/:slug", <CityPage />);
    expect(await screen.findByRole("heading", { level: 1, name: "Events in Pune" })).toBeTruthy();
    expect(await screen.findByRole("link", { name: /Sunset Sessions/ })).toBeTruthy();
  });

  it("does not invent a page for an unknown city", async () => {
    mockApi({ "GET /api/discover": () => ({ json: { categories: [], cities: [] } }) });
    renderAt("/cities/atlantis", "/cities/:slug", <CityPage />);
    expect(await screen.findByText("No events in this city")).toBeTruthy();
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex,nofollow");
  });
});
