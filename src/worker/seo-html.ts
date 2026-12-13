import { CATEGORY_INFO } from "../shared/categories";
import { formatPrice } from "../shared/money";
import { SITE, type PageMeta } from "../shared/seo";
import { categoryPath, cityPath, eventPath } from "../shared/slug";
import type { EventDto } from "../shared/types";

export const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// "<" is escaped so event text can never close the script element early.
const jsonLdTag = (data: object) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;

const tag = (attr: "name" | "property", key: string, value: string) => `<meta ${attr}="${key}" content="${esc(value)}" />`;

/** Everything a crawler or link-preview bot reads from <head>, built from one PageMeta so the tags cannot disagree. */
export function headTags(meta: PageMeta, jsonLd: object[] = []): string {
  const { image } = meta;
  return [
    `<title>${esc(meta.title)}</title>`,
    tag("name", "description", meta.description),
    tag("name", "robots", meta.robots),
    `<link rel="canonical" href="${esc(meta.canonical)}" />`,
    tag("property", "og:title", meta.title),
    tag("property", "og:description", meta.description),
    tag("property", "og:type", "website"),
    tag("property", "og:url", meta.canonical),
    tag("property", "og:site_name", SITE.name),
    tag("property", "og:locale", SITE.locale),
    tag("property", "og:image", image.url),
    tag("property", "og:image:width", String(image.width)),
    tag("property", "og:image:height", String(image.height)),
    tag("property", "og:image:alt", image.alt),
    tag("name", "twitter:card", "summary_large_image"),
    tag("name", "twitter:title", meta.title),
    tag("name", "twitter:description", meta.description),
    tag("name", "twitter:image", image.url),
    tag("name", "twitter:image:alt", image.alt),
    ...jsonLd.map(jsonLdTag),
  ].join("");
}

/** Head for pages that must never be indexed: no canonical, no social card. */
export const noindexHead = (title: string) => `<title>${esc(title)}</title>${tag("name", "robots", "noindex,nofollow")}`;

/** Swaps the app shell's SEO region for page-specific tags and puts readable content inside #root until React replaces it. */
export function inject(shell: string, head: string, body: string): string {
  return shell
    .replace(/<!--seo:start-->[\s\S]*?<!--seo:end-->/, () => head)
    .replace('<div id="root"></div>', () => `<div id="root">${body}</div>`);
}

const when = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

const link = (href: string, text: string) => `<a href="${esc(href)}">${esc(text)}</a>`;

export function eventList(events: EventDto[]): string {
  const items = events.map(
    (e) =>
      `<li>${link(eventPath(e), e.name)} <span>${esc(when.format(new Date(e.startsAt)))} · ${esc(e.venue)} · ${esc(formatPrice(e.pricePaise))}</span></li>`,
  );
  return `<ul>${items.join("")}</ul>`;
}

export function breadcrumbNav(items: { name: string; href?: string }[]): string {
  const li = items.map((i) => `<li>${i.href ? link(i.href, i.name) : esc(i.name)}</li>`);
  return `<nav aria-label="Breadcrumb"><ol>${li.join("")}</ol></nav>`;
}

type Counts = { categories: { slug: string; plural: string; count: number }[]; cities: { name: string; slug: string; count: number }[] };

export function homeBody(counts: Counts, events: EventDto[]): string {
  const cats = counts.categories.map((c) => `<li>${link(categoryPath(c.slug), c.plural)} (${c.count})</li>`).join("");
  const cities = counts.cities.map((c) => `<li>${link(cityPath(c.slug), `Events in ${c.name}`)} (${c.count})</li>`).join("");
  return [
    "<main data-prerender>",
    "<h1>Find your next night out.</h1>",
    "<p>Concerts, conferences, matches and more. Book in seconds, walk in with a QR code.</p>",
    cats ? `<nav aria-label="Browse by category"><h2>Browse by category</h2><ul>${cats}</ul></nav>` : "",
    cities ? `<nav aria-label="Cities"><h2>Cities with upcoming events</h2><ul>${cities}</ul></nav>` : "",
    events.length ? `<section><h2>Upcoming events</h2>${eventList(events)}</section>` : "",
    "</main>",
  ].join("");
}

export function listingBody(crumbs: { name: string; href?: string }[], heading: string, intro: string, events: EventDto[]): string {
  return `<main data-prerender>${breadcrumbNav(crumbs)}<h1>${esc(heading)}</h1><p>${esc(intro)}</p>${eventList(events)}</main>`;
}

export function eventBody(event: EventDto, crumbs: { name: string; href?: string }[], related: EventDto[]): string {
  const state = event.started ? "This event has already taken place." : event.soldOut ? "Sold out." : `${event.availableSeats} seats left.`;
  const info = CATEGORY_INFO[event.category];
  return [
    "<main data-prerender>",
    breadcrumbNav(crumbs),
    `<h1>${esc(event.name)}</h1>`,
    event.description ? `<p>${esc(event.description)}</p>` : "",
    `<ul><li>${esc(info.label)}</li><li>${esc(when.format(new Date(event.startsAt)))}</li><li>${esc(event.venue)}${event.city ? `, ${esc(event.city)}` : ""}</li><li>${esc(formatPrice(event.pricePaise))} per ticket</li><li>${esc(state)}</li></ul>`,
    related.length ? `<section><h2>More like this</h2>${eventList(related)}</section>` : "",
    "</main>",
  ].join("");
}

export const notFoundBody = (what: string) =>
  `<main data-prerender><h1>${esc(what)}</h1><p>${link("/", "Browse upcoming events")}</p></main>`;
