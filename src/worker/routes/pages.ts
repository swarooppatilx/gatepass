import { type Context, Hono } from "hono";
import { CATEGORY_INFO, categoryFromSlug } from "../../shared/categories";
import { searchSchema } from "../../shared/schemas";
import { RETENTION_DAYS, breadcrumbJsonLd, categoryMeta, cityMeta, eventJsonLd, eventMeta, homeJsonLd, homeMeta } from "../../shared/seo";
import { categoryPath, cityPath, eventPath } from "../../shared/slug";
import { AppError } from "../errors";
import type { AppEnv } from "../middleware";
import { eventBody, headTags, homeBody, inject, listingBody, noindexHead, notFoundBody } from "../seo-html";
import { discover, getEvent, searchEvents, toEventDto } from "../services/events";
import { events as eventsTable } from "../db/schema";
import { drizzle } from "drizzle-orm/d1";
import { asc, gt } from "drizzle-orm";

type Ctx = Context<AppEnv>;
type Shell = (c: Ctx) => Promise<string>;

const DAY = 86_400_000;
const FILTER_KEYS = ["q", "category", "price", "from", "to", "sort", "page"];
const PRIVATE_PATHS = [
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/email-verified",
  "/account",
  "/account/*",
  "/bookings",
  "/bookings/*",
  "/admin",
  "/admin/*",
  "/scan",
];
// shortcut: one sitemap file holds at most 50,000 URLs; switch to a sitemap index well before that many events exist.
const SITEMAP_EVENT_LIMIT = 49_000;

const origin = (c: Ctx) => c.env.APP_URL.replace(/\/$/, "");
const upcoming = (env: Env, params: Record<string, string>) => searchEvents(env, searchSchema.parse(params));

/**
 * Public pages are the one place the Worker (not the static asset layer) answers HTML, so that crawlers and
 * link-preview bots get event-specific tags and readable content in the first response. Browsers get the same
 * document plus the app's script, which replaces #root's content once React mounts.
 */
export function createPagesApp(getShell: Shell) {
  const app = new Hono<AppEnv>({ strict: false });

  const render = async (c: Ctx, head: string, body: string, status: 200 | 404 = 200) =>
    c.html(inject(await getShell(c), head, body), status, { "cache-control": "public, max-age=60" });

  const notFoundPage = (c: Ctx, what: string) => render(c, noindexHead(`${what} | Gatepass`), notFoundBody(what), 404);

  app.get("/", async (c) => {
    const query = Object.fromEntries(FILTER_KEYS.map((k) => [k, c.req.query(k)]));
    const [counts, page] = await Promise.all([discover(c.env), upcoming(c.env, { limit: "12" })]);
    return render(c, headTags(homeMeta(origin(c), query), homeJsonLd(origin(c))), homeBody(counts, page.events));
  });

  app.get("/events", (c) => c.redirect("/", 301));

  app.get("/events/:ref", async (c) => {
    let row: Awaited<ReturnType<typeof getEvent>>;
    try {
      row = await getEvent(c.env, c.req.param("ref"));
    } catch (err) {
      if (err instanceof AppError || err instanceof URIError) return notFoundPage(c, "Event not found");
      throw err;
    }
    // Only the id suffix identifies the event; every other spelling of the URL collapses onto one canonical page.
    if (new URL(c.req.url).pathname !== eventPath(row)) return c.redirect(eventPath(row), 301);

    const now = Date.now();
    const event = toEventDto(row, now);
    const o = origin(c);
    const [counts, similar] = await Promise.all([discover(c.env, now), upcoming(c.env, { category: event.category, limit: "4" })]);
    const category = CATEGORY_INFO[event.category];
    const citySlug = event.city ? counts.cities.find((x) => x.name.toLowerCase() === event.city?.toLowerCase())?.slug : undefined;
    const crumbs = [
      { name: "Home", href: "/" },
      ...(counts.categories.some((x) => x.category === event.category)
        ? [{ name: category.plural, href: categoryPath(category.slug) }]
        : []),
      ...(event.city && citySlug ? [{ name: event.city, href: cityPath(citySlug) }] : []),
      { name: event.name },
    ];
    const ldCrumbs = crumbs.map((x) => ({ name: x.name, url: `${o}${x.href ?? eventPath(event)}` }));
    return render(
      c,
      headTags(eventMeta(event, o, now), [eventJsonLd(event, o, now), breadcrumbJsonLd(ldCrumbs)]),
      eventBody(event, crumbs, similar.events.filter((e) => e.id !== event.id).slice(0, 3)),
    );
  });

  app.get("/categories/:slug", async (c) => {
    const category = categoryFromSlug(c.req.param("slug"));
    if (!category) return notFoundPage(c, "Category not found");
    const page = await upcoming(c.env, { category, limit: "24" });
    // A category with nothing to show is not a page worth indexing.
    if (page.total === 0) return notFoundPage(c, "Category not found");
    const o = origin(c);
    const info = CATEGORY_INFO[category];
    const crumbs = [{ name: "Home", href: "/" }, { name: info.plural }];
    return render(
      c,
      headTags(categoryMeta(category, o, page.total), [
        breadcrumbJsonLd([
          { name: "Home", url: `${o}/` },
          { name: info.plural, url: `${o}${categoryPath(info.slug)}` },
        ]),
      ]),
      listingBody(crumbs, info.plural, info.intro, page.events),
    );
  });

  app.get("/cities/:slug", async (c) => {
    const { cities } = await discover(c.env);
    const city = cities.find((x) => x.slug === c.req.param("slug"));
    if (!city) return notFoundPage(c, "City not found");
    const page = await upcoming(c.env, { city: city.name, limit: "24" });
    const o = origin(c);
    const crumbs = [{ name: "Home", href: "/" }, { name: city.name }];
    return render(
      c,
      headTags(cityMeta(city.name, city.slug, o, page.total), [
        breadcrumbJsonLd([
          { name: "Home", url: `${o}/` },
          { name: city.name, url: `${o}${cityPath(city.slug)}` },
        ]),
      ]),
      listingBody(crumbs, `Events in ${city.name}`, `Upcoming events in ${city.name}, with dates, venues and ticket prices.`, page.events),
    );
  });

  // Account, booking, ticket and admin screens are client-rendered and personal: never indexed, and no data is embedded.
  for (const path of PRIVATE_PATHS) {
    app.get(path, async (c) => {
      const res = await render(c, noindexHead("Gatepass"), "");
      res.headers.set("x-robots-tag", "noindex, nofollow");
      res.headers.set("cache-control", "no-store");
      return res;
    });
  }

  app.get("/sitemap.xml", async (c) => {
    const o = origin(c);
    const now = Date.now();
    const [{ categories, cities }, rows] = await Promise.all([
      discover(c.env, now),
      drizzle(c.env.DB)
        .select({ id: eventsTable.id, name: eventsTable.name, updatedAt: eventsTable.updatedAt })
        .from(eventsTable)
        .where(gt(eventsTable.startsAt, now - RETENTION_DAYS * DAY))
        .orderBy(asc(eventsTable.startsAt))
        .limit(SITEMAP_EVENT_LIMIT),
    ]);
    const entry = (path: string, lastmod?: number) =>
      `<url><loc>${o}${path}</loc>${lastmod ? `<lastmod>${new Date(lastmod).toISOString()}</lastmod>` : ""}</url>`;
    const urls = [
      entry("/"),
      ...categories.map((x) => entry(categoryPath(x.slug))),
      ...cities.map((x) => entry(cityPath(x.slug))),
      ...rows.map((r) => entry(eventPath(r), r.updatedAt)),
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>`;
    return c.body(xml, 200, { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=300" });
  });

  app.get("/robots.txt", (c) => {
    const lines = [
      "User-agent: *",
      "Allow: /",
      "Disallow: /api/",
      "Disallow: /admin",
      "Disallow: /bookings",
      "Disallow: /scan",
      "Disallow: /login",
      "Disallow: /register",
      "Disallow: /forgot-password",
      "Disallow: /reset-password",
      "Disallow: /email-verified",
      "Disallow: /account",
      "",
      `Sitemap: ${origin(c)}/sitemap.xml`,
      "",
    ];
    return c.text(lines.join("\n"), 200, { "cache-control": "public, max-age=3600" });
  });

  return app;
}
