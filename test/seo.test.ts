import { describe, expect, it } from "vitest";
import { CATEGORY_INFO, categoryFromSlug } from "../src/shared/categories";
import {
  breadcrumbJsonLd,
  categoryMeta,
  eventJsonLd,
  eventMeta,
  homeJsonLd,
  homeMeta,
  indexableEvent,
  socialImage,
} from "../src/shared/seo";
import { eventPath, eventSlug, parseEventParam, slugify } from "../src/shared/slug";
import type { EventDto } from "../src/shared/types";

const ORIGIN = "https://tickets.example.test";
const NOW = Date.parse("2026-12-10T00:00:00Z");
const DAY = 86_400_000;

const event = (over: Partial<EventDto> = {}): EventDto => ({
  id: "a82f31c0-1111-4222-8333-444455556666",
  code: "PUN-TECH-27",
  name: "Pune Tech Summit 2027",
  description: "Two days of talks.",
  venue: "Balewadi Stadium Hall",
  city: "Pune",
  category: "conference",
  startsAt: new Date(NOW + 30 * DAY).toISOString(),
  pricePaise: 149_900,
  totalSeats: 100,
  availableSeats: 40,
  soldOut: false,
  started: false,
  imageUrl: null,
  isSeed: false,
  createdAt: new Date(NOW).toISOString(),
  updatedAt: new Date(NOW).toISOString(),
  ...over,
});

describe("slugify", () => {
  it.each([
    ["Pune Tech Summit 2027", "pune-tech-summit-2027"],
    ["Café Müller's Night", "cafe-mullers-night"],
    ["Rock & Roll!!", "rock-and-roll"],
    ["  --Hello,   World--  ", "hello-world"],
    ["<script>alert(1)</script>", "script-alert-1-script"],
    ["🎉🎉", "event"],
    ["", "event"],
  ])("%j -> %j", (input, expected) => expect(slugify(input)).toBe(expected));

  it("caps the length without leaving a trailing hyphen", () => {
    const slug = slugify("word ".repeat(40));
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("event URLs", () => {
  it("combines the name slug with the first eight hex characters of the id", () => {
    expect(eventSlug(event())).toBe("pune-tech-summit-2027-a82f31c0");
    expect(eventPath(event())).toBe("/events/pune-tech-summit-2027-a82f31c0");
  });

  it("keeps similarly named events apart", () => {
    const other = event({ id: "b11f31c0-1111-4222-8333-444455556666" });
    expect(eventSlug(other)).not.toBe(eventSlug(event()));
  });

  it("parses slugs, bare ids and rejects everything else", () => {
    expect(parseEventParam("pune-tech-summit-2027-a82f31c0")).toEqual({ kind: "short", short: "a82f31c0" });
    expect(parseEventParam("PUNE-X-A82F31C0")).toEqual({ kind: "short", short: "a82f31c0" });
    expect(parseEventParam("a82f31c0-1111-4222-8333-444455556666")).toEqual({ kind: "uuid", id: "a82f31c0-1111-4222-8333-444455556666" });
    for (const bad of ["", "nonsense", "name-xyz12345", "name-a82f31c", "../etc/passwd", "a82f31c0", "x-a82f31c0z"]) {
      expect(parseEventParam(bad), bad).toBeNull();
    }
  });
});

describe("event metadata", () => {
  it("builds the title, description and canonical URL from real data", () => {
    const m = eventMeta(event(), ORIGIN, NOW);
    expect(m.title).toBe("Pune Tech Summit 2027 | Tickets, Date & Venue | Gatepass");
    expect(m.canonical).toBe(`${ORIGIN}/events/pune-tech-summit-2027-a82f31c0`);
    expect(m.description).toContain("Pune Tech Summit 2027");
    expect(m.description).toContain("Conference");
    expect(m.description).toContain("Balewadi Stadium Hall, Pune");
    expect(m.description).toContain("9 Jan 2027");
    expect(m.description).toContain("₹1,499");
    expect(m.description.length).toBeLessThanOrEqual(200);
  });

  it("does not repeat the city when the venue already names it", () => {
    const m = eventMeta(event({ venue: "Phoenix Open Grounds, Pune" }), ORIGIN, NOW);
    expect(m.description).not.toContain("Pune, Pune");
  });

  it("shortens the title for long names and never invents a missing price or city", () => {
    const long = eventMeta(event({ name: "The Annual International Conference on Distributed Systems Engineering" }), ORIGIN, NOW);
    expect(long.title.length).toBeLessThanOrEqual(70);
    const free = eventMeta(event({ pricePaise: 0, city: null }), ORIGIN, NOW);
    expect(free.description).toContain("Free");
    expect(free.description).not.toContain("null");
  });

  it("gives different events different titles", () => {
    expect(eventMeta(event({ name: "A Show" }), ORIGIN, NOW).title).not.toBe(eventMeta(event({ name: "B Show" }), ORIGIN, NOW).title);
  });
});

describe("indexing rules", () => {
  it("indexes upcoming and recently finished events, but not old ones", () => {
    expect(indexableEvent(event(), NOW)).toBe(true);
    expect(indexableEvent(event({ startsAt: new Date(NOW - 30 * DAY).toISOString(), started: true }), NOW)).toBe(true);
    expect(indexableEvent(event({ startsAt: new Date(NOW - 200 * DAY).toISOString(), started: true }), NOW)).toBe(false);
    expect(eventMeta(event({ startsAt: new Date(NOW - 200 * DAY).toISOString(), started: true }), ORIGIN, NOW).robots).toBe(
      "noindex,follow",
    );
  });
});

describe("social images", () => {
  it("uses a sized JPEG rendition of a Cloudinary cover", () => {
    const img = socialImage(event({ imageUrl: "https://res.cloudinary.com/demo/image/upload/v1/events/x/pic.png" }), ORIGIN);
    expect(img.url).toBe("https://res.cloudinary.com/demo/image/upload/c_fill,w_1200,h_630,f_jpg,q_auto/v1/events/x/pic.png");
    expect(img).toMatchObject({ width: 1200, height: 630 });
    expect(img.alt).toContain("Pune Tech Summit 2027");
  });

  it("maps bundled artwork to its raster twin, because crawlers ignore SVG", () => {
    expect(socialImage(event({ imageUrl: "/seed/concert.svg" }), ORIGIN).url).toBe(`${ORIGIN}/seed/concert-og.jpg`);
  });

  it("falls back to category artwork, then to the branded default", () => {
    expect(socialImage(event({ category: "sports" }), ORIGIN).url).toBe(`${ORIGIN}/seed/sports-og.jpg`);
    expect(socialImage(event({ category: "other" }), ORIGIN).url).toBe(`${ORIGIN}/og-default.png`);
  });
});

describe("event JSON-LD", () => {
  const ld = eventJsonLd(event(), ORIGIN, NOW) as Record<string, any>;

  it("describes the event with accurate offers", () => {
    expect(ld["@context"]).toBe("https://schema.org");
    expect(ld["@type"]).toBe("Event");
    expect(ld.name).toBe("Pune Tech Summit 2027");
    expect(ld.url).toBe(`${ORIGIN}/events/pune-tech-summit-2027-a82f31c0`);
    expect(ld.startDate).toBe("2027-01-09T05:30:00+05:30");
    expect(ld.eventStatus).toBe("https://schema.org/EventScheduled");
    expect(ld.eventAttendanceMode).toBe("https://schema.org/OfflineEventAttendanceMode");
    expect(ld.offers).toMatchObject({
      "@type": "Offer",
      price: "1499",
      priceCurrency: "INR",
      availability: "https://schema.org/InStock",
      url: ld.url,
    });
  });

  it("uses a postal address when the city is known and plain text otherwise", () => {
    expect(ld.location).toEqual({
      "@type": "Place",
      name: "Balewadi Stadium Hall",
      address: { "@type": "PostalAddress", addressLocality: "Pune", addressCountry: "IN" },
    });
    expect((eventJsonLd(event({ city: null }), ORIGIN, NOW) as Record<string, any>).location.address).toBe("Balewadi Stadium Hall");
  });

  it("never invents organizers, performers or end dates", () => {
    expect(ld).not.toHaveProperty("organizer");
    expect(ld).not.toHaveProperty("performer");
    expect(ld).not.toHaveProperty("endDate");
  });

  it("reflects sold-out stock, and drops offers once the event has started", () => {
    expect((eventJsonLd(event({ soldOut: true, availableSeats: 0 }), ORIGIN, NOW) as Record<string, any>).offers.availability).toBe(
      "https://schema.org/SoldOut",
    );
    expect(eventJsonLd(event({ started: true }), ORIGIN, NOW)).not.toHaveProperty("offers");
  });

  it("reports free events as price 0", () => {
    expect((eventJsonLd(event({ pricePaise: 0 }), ORIGIN, NOW) as Record<string, any>).offers.price).toBe("0");
  });
});

describe("site and listing metadata", () => {
  it("emits Organization and WebSite (with a real search action) for the home page", () => {
    const ld = homeJsonLd(ORIGIN) as Record<string, any>[];
    const org = ld[0]!;
    const site = ld[1]!;
    expect(org).toMatchObject({ "@type": "Organization", url: ORIGIN });
    expect(site["@type"]).toBe("WebSite");
    expect(site.potentialAction.target.urlTemplate).toBe(`${ORIGIN}/?q={search_term_string}`);
    expect(homeMeta(ORIGIN, { q: "x" }).robots).toBe("noindex,follow");
    expect(homeMeta(ORIGIN, {}).robots).toBe("index,follow");
    expect(homeMeta(ORIGIN, { q: "x" }).canonical).toBe(`${ORIGIN}/`);
  });

  it("builds ordered breadcrumbs", () => {
    const ld = breadcrumbJsonLd([
      { name: "Home", url: `${ORIGIN}/` },
      { name: "Concerts", url: `${ORIGIN}/categories/concerts` },
    ]) as Record<string, any>;
    expect(ld.itemListElement.map((i: any) => [i.position, i.name])).toEqual([
      [1, "Home"],
      [2, "Concerts"],
    ]);
  });

  it("gives each category its own slug, title and copy", () => {
    expect(categoryFromSlug("concerts")).toBe("concert");
    expect(categoryFromSlug("nope")).toBeNull();
    const titles = new Set(
      Object.values(CATEGORY_INFO).map((c) => categoryMeta(c.slug === "concerts" ? "concert" : "sports", ORIGIN, 3).title),
    );
    expect(titles.size).toBe(2);
    expect(categoryMeta("concert", ORIGIN, 3).canonical).toBe(`${ORIGIN}/categories/concerts`);
  });
});
