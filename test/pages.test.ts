import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createPagesApp } from "../src/worker/routes/pages";
import { eventPath, eventSlug } from "../src/shared/slug";
import { HOUR, createEvent, signUp } from "./helpers";

const SHELL =
  '<!doctype html><html lang="en"><head><meta charset="UTF-8"/><!--seo:start--><title>Default</title><!--seo:end--></head><body><div id="root"></div><script type="module" src="/assets/app.js"></script></body></html>';
const app = createPagesApp(async () => SHELL);
const ORIGIN = env.APP_URL;
const get = (path: string, headers: Record<string, string> = {}) => app.request(`${ORIGIN}${path}`, { headers, redirect: "manual" }, env);

const attr = (html: string, selector: RegExp) => selector.exec(html)?.[1];
const meta = (html: string, key: string) => attr(html, new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`));
const jsonLd = (html: string) =>
  [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1] ?? "null"));
const soon = (h: number) => new Date(Date.now() + h * HOUR).toISOString();

async function seed() {
  const admin = await signUp("admin");
  const ev = await createEvent(admin.cookie, {
    name: "Pune Tech Summit 2027",
    code: "PTS-27",
    city: "Pune",
    category: "conference",
    venue: "Balewadi Hall",
    startsAt: soon(72),
    pricePaise: 149_900,
    description: "Two days of talks.",
  });
  return { admin, ev };
}

describe("event pages deliver their metadata in the initial HTML", () => {
  it("renders title, description, canonical, Open Graph, Twitter card and JSON-LD", async () => {
    const { ev } = await seed();
    const res = await get(eventPath(ev));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const html = await res.text();
    const canonical = `${ORIGIN}${eventPath(ev)}`;

    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain("<title>Pune Tech Summit 2027 | Tickets, Date &amp; Venue | Gatepass</title>");
    expect(meta(html, "description")).toContain("Balewadi Hall, Pune");
    expect(meta(html, "robots")).toBe("index,follow");
    expect(attr(html, /<link rel="canonical" href="([^"]*)"/)).toBe(canonical);
    expect(meta(html, "og:title")).toContain("Pune Tech Summit 2027");
    expect(meta(html, "og:description")).toBe(meta(html, "description"));
    expect(meta(html, "og:url")).toBe(canonical);
    expect(meta(html, "og:type")).toBe("website");
    expect(meta(html, "og:site_name")).toBe("Gatepass");
    expect(meta(html, "og:locale")).toBe("en_IN");
    expect(meta(html, "og:image")).toBe(`${ORIGIN}/seed/conference-og.jpg`);
    expect(meta(html, "og:image:alt")).toBeTruthy();
    expect(meta(html, "og:image:width")).toBe("1200");
    expect(meta(html, "twitter:card")).toBe("summary_large_image");
    expect(meta(html, "twitter:title")).toBe(meta(html, "og:title"));
    expect(meta(html, "twitter:image")).toBe(meta(html, "og:image"));
    expect(meta(html, "twitter:image:alt")).toBe(meta(html, "og:image:alt"));

    const [event, crumbs] = jsonLd(html);
    expect(event).toMatchObject({ "@type": "Event", name: "Pune Tech Summit 2027", url: canonical });
    expect(event.offers).toMatchObject({ price: "1499", priceCurrency: "INR", availability: "https://schema.org/InStock", url: canonical });
    expect(crumbs["@type"]).toBe("BreadcrumbList");
    expect(crumbs.itemListElement.map((i: { name: string }) => i.name)).toEqual(["Home", "Conferences", "Pune", "Pune Tech Summit 2027"]);
  });

  it("contains real content before any JavaScript runs, and still boots the app", async () => {
    const { ev } = await seed();
    const html = await (await get(eventPath(ev))).text();
    const root = /<div id="root">([\s\S]*?)<\/div><script/.exec(html)?.[1] ?? "";
    expect(root).toMatch(/<h1[^>]*>Pune Tech Summit 2027<\/h1>/);
    expect(root).toContain("Balewadi Hall");
    expect(root).toContain("₹1,499");
    expect(root).toContain('href="/categories/conferences"');
    expect(html).toContain('<script type="module" src="/assets/app.js"></script>');
    expect(html.match(/<h1/g)).toHaveLength(1);
  });

  it("serves the same HTML to social and search crawlers as to browsers", async () => {
    const { ev } = await seed();
    const browser = await (await get(eventPath(ev))).text();
    for (const ua of ["facebookexternalhit/1.1", "Twitterbot/1.0", "WhatsApp/2.23", "LinkedInBot/1.0", "Googlebot/2.1"]) {
      expect(await (await get(eventPath(ev), { "user-agent": ua })).text()).toBe(browser);
    }
  });

  it("escapes event text in the head, the body and the JSON-LD", async () => {
    const admin = await signUp("admin");
    const ev = await createEvent(admin.cookie, {
      name: `<script>alert("x")</script> Night`,
      code: "XSS-1",
      description: `</script><img src=x onerror=alert(1)>`,
    });
    const html = await (await get(eventPath(ev))).text();
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;script&gt;");
    const lds = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    expect(lds.length).toBeGreaterThan(0);
    for (const m of lds) expect(() => JSON.parse(m[1] ?? "")).not.toThrow();
  });

  it("permanently redirects stale names and bare ids to the canonical URL, dropping tracking parameters", async () => {
    const { ev } = await seed();
    const stale = await get(`/events/old-name-${ev.id.slice(0, 8)}?utm_source=x`);
    expect(stale.status).toBe(301);
    expect(stale.headers.get("location")).toBe(eventPath(ev));
    expect((await get(`/events/${ev.id}`)).status).toBe(301);
    expect((await get(`${eventPath(ev)}/`)).status).toBe(301);
    expect((await get(eventPath(ev))).status).toBe(200);
  });

  it("answers a real 404 for unknown or malformed event references", async () => {
    for (const path of ["/events/nope-00000000", "/events/garbage", "/events/%E0%A4%A"]) {
      const res = await get(path);
      expect(res.status, path).toBe(404);
      const html = await res.text();
      expect(meta(html, "robots")).toBe("noindex,nofollow");
      expect(html).toContain("<title>");
    }
  });

  it("keeps recent past events indexable but marks old ones noindex", async () => {
    const { ev } = await seed();
    await env.DB.prepare("UPDATE events SET starts_at = ? WHERE id = ?")
      .bind(Date.now() - 10 * 24 * HOUR, ev.id)
      .run();
    const recent = await (await get(eventPath(ev))).text();
    expect(meta(recent, "robots")).toBe("index,follow");
    expect(jsonLd(recent)[0]).not.toHaveProperty("offers");
    await env.DB.prepare("UPDATE events SET starts_at = ? WHERE id = ?")
      .bind(Date.now() - 200 * 24 * HOUR, ev.id)
      .run();
    expect(meta(await (await get(eventPath(ev))).text(), "robots")).toBe("noindex,follow");
  });

  it("reports sold-out stock in structured data", async () => {
    const { ev } = await seed();
    await env.DB.prepare("UPDATE events SET available_seats = 0 WHERE id = ?").bind(ev.id).run();
    expect(jsonLd(await (await get(eventPath(ev))).text())[0].offers.availability).toBe("https://schema.org/SoldOut");
  });
});

describe("home, category and city pages", () => {
  it("links the home page to categories, cities and events with real counts", async () => {
    const { ev } = await seed();
    const html = await (await get("/")).text();
    expect(html).toContain("<title>Gatepass: find events and book tickets</title>");
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('href="/categories/conferences"');
    expect(html).toContain('href="/cities/pune"');
    expect(html).toContain(`href="${eventPath(ev)}"`);
    expect(meta(html, "robots")).toBe("index,follow");
    const [org, site] = jsonLd(html);
    expect(org["@type"]).toBe("Organization");
    expect(site["@type"]).toBe("WebSite");
  });

  it("noindexes filtered and searched home URLs and points them at the plain home page", async () => {
    await seed();
    for (const q of ["?q=jazz", "?category=concert", "?page=2&sort=price_asc"]) {
      const html = await (await get(`/${q}`)).text();
      expect(meta(html, "robots"), q).toBe("noindex,follow");
      expect(attr(html, /<link rel="canonical" href="([^"]*)"/), q).toBe(`${ORIGIN}/`);
    }
  });

  it("redirects /events to the discovery page", async () => {
    const res = await get("/events");
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("/");
  });

  it("builds a category page with unique metadata, breadcrumbs and event links", async () => {
    const { ev } = await seed();
    const res = await get("/categories/conferences");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("<title>Conferences: upcoming dates, venues and tickets | Gatepass</title>");
    expect(html).toMatch(/<h1[^>]*>Conferences<\/h1>/);
    expect(html).toContain(`href="${eventPath(ev)}"`);
    expect(attr(html, /<link rel="canonical" href="([^"]*)"/)).toBe(`${ORIGIN}/categories/conferences`);
    expect(jsonLd(html).some((l) => l["@type"] === "BreadcrumbList")).toBe(true);
  });

  it("builds a city page, and 404s for categories and cities with nothing to show", async () => {
    await seed();
    const city = await get("/cities/pune");
    expect(city.status).toBe(200);
    expect(await city.text()).toMatch(/<h1[^>]*>Events in Pune<\/h1>/);
    for (const path of ["/cities/atlantis", "/categories/concerts", "/categories/nonsense"])
      expect((await get(path)).status, path).toBe(404);
  });
});

describe("private routes and crawler files", () => {
  it.each(["/login", "/register", "/bookings", "/bookings/abc", "/admin", "/admin/events/new", "/scan"])(
    "%s is noindex and carries no data",
    async (path) => {
      await seed();
      const res = await get(path);
      expect(res.status).toBe(200);
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      const html = await res.text();
      expect(meta(html, "robots")).toBe("noindex,nofollow");
      expect(html).not.toContain("Pune Tech Summit");
    },
  );

  it("generates a sitemap from canonical URLs with real lastmod values", async () => {
    const { ev } = await seed();
    const old = await createEvent((await signUp("admin")).cookie, { name: "Ancient Show", code: "OLD-1" });
    await env.DB.prepare("UPDATE events SET starts_at = ? WHERE id = ?")
      .bind(Date.now() - 200 * 24 * HOUR, old.id)
      .run();
    const res = await get("/sitemap.xml");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/xml");
    expect(res.headers.get("cache-control")).toContain("max-age");
    const xml = await res.text();
    const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toContain(`${ORIGIN}/`);
    expect(locs).toContain(`${ORIGIN}/categories/conferences`);
    expect(locs).toContain(`${ORIGIN}/cities/pune`);
    expect(locs).toContain(`${ORIGIN}${eventPath(ev)}`);
    expect(locs).not.toContain(`${ORIGIN}${eventPath(old)}`);
    expect(new Set(locs).size).toBe(locs.length);
    for (const loc of locs) expect(loc).not.toMatch(/\/(login|register|bookings|admin|scan|api)(\/|$)/);
    const row = await env.DB.prepare("SELECT updated_at FROM events WHERE id = ?").bind(ev.id).first<{ updated_at: number }>();
    expect(xml).toContain(`<lastmod>${new Date(row?.updated_at ?? 0).toISOString()}</lastmod>`);
  });

  it("serves robots.txt that allows public pages, blocks private areas and names the sitemap", async () => {
    const res = await get("/robots.txt");
    expect(res.headers.get("content-type")).toContain("text/plain");
    const text = await res.text();
    expect(text).toContain("User-agent: *");
    expect(text).toContain("Allow: /");
    for (const path of ["/api/", "/admin", "/bookings", "/scan", "/login", "/register"]) expect(text).toContain(`Disallow: ${path}`);
    expect(text).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
    expect(text).not.toMatch(/Disallow: \/(assets|seed|events)/);
  });
});

describe("slug in URLs", () => {
  it("uses the same slug the API resolves", async () => {
    const { ev } = await seed();
    expect(eventPath(ev)).toBe(`/events/${eventSlug(ev)}`);
  });
});
