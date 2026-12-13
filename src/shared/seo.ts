import { CATEGORY_INFO } from "./categories";
import { formatPrice } from "./money";
import type { EventDto } from "./types";
import { categoryPath, cityPath, eventPath } from "./slug";

export const SITE = { name: "Gatepass", locale: "en_IN", themeColor: "#f6821f", tagline: "Events and tickets" } as const;

/** Past events stay indexable for this long: finished events still answer "when and where was it". */
export const RETENTION_DAYS = 90;
const DAY = 86_400_000;

export type Robots = "index,follow" | "noindex,follow" | "noindex,nofollow";
export type SocialImage = { url: string; alt: string; width: number; height: number };
export type PageMeta = { title: string; description: string; canonical: string; robots: Robots; image: SocialImage };

type EventLike = Pick<
  EventDto,
  "id" | "name" | "description" | "venue" | "city" | "category" | "startsAt" | "pricePaise" | "soldOut" | "started" | "imageUrl"
>;

const istDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const IST_OFFSET_MS = 5.5 * 3_600_000;
const istIso = (ms: number) => `${new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 19)}+05:30`;

const DEFAULT_IMAGE = (origin: string): SocialImage => ({
  url: `${origin}/og-default.png`,
  alt: `${SITE.name}: ${SITE.tagline}`,
  width: 1200,
  height: 630,
});

export const indexableEvent = (e: Pick<EventDto, "startsAt">, now: number) => Date.parse(e.startsAt) > now - RETENTION_DAYS * DAY;

/** Crawlers ignore SVG, so bundled artwork is shared through a JPEG twin; Cloudinary covers get a 1200x630 JPEG rendition. */
export function socialImage(event: Pick<EventLike, "name" | "venue" | "category" | "imageUrl">, origin: string): SocialImage {
  const alt = `${event.name} at ${event.venue}`;
  const url = event.imageUrl;
  if (url?.startsWith("https://res.cloudinary.com/") && url.includes("/image/upload/")) {
    return { url: url.replace("/image/upload/", "/image/upload/c_fill,w_1200,h_630,f_jpg,q_auto/"), alt, width: 1200, height: 630 };
  }
  if (url?.startsWith("/seed/") && url.endsWith(".svg")) {
    return { url: `${origin}${url.replace(/\.svg$/, "-og.jpg")}`, alt, width: 1200, height: 630 };
  }
  const art = CATEGORY_INFO[event.category]?.art;
  return art
    ? { url: `${origin}/seed/${art}-og.jpg`, alt: `${event.name} (${CATEGORY_INFO[event.category].label} event)`, width: 1200, height: 630 }
    : DEFAULT_IMAGE(origin);
}

const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`);

function eventTitle(name: string) {
  for (const candidate of [
    `${name} | Tickets, Date & Venue | ${SITE.name}`,
    `${name} | Tickets | ${SITE.name}`,
    `${name} | ${SITE.name}`,
  ]) {
    if (candidate.length <= 70) return candidate;
  }
  return clip(`${name} | ${SITE.name}`, 70);
}

const whereOf = (venue: string, city: string | null) =>
  city && !venue.toLowerCase().includes(city.toLowerCase()) ? `${venue}, ${city}` : venue;

export function eventMeta(event: EventLike, origin: string, now: number): PageMeta {
  const past = event.started || Date.parse(event.startsAt) <= now;
  const price = event.pricePaise === 0 ? "Free tickets." : `Tickets from ${formatPrice(event.pricePaise)}.`;
  const label = CATEGORY_INFO[event.category]?.label ?? "Event";
  const date = istDate.format(new Date(event.startsAt));
  const description = `${event.name}: ${label} event on ${date} at ${whereOf(event.venue, event.city)}. ${past ? "This event has already taken place." : price}`;
  return {
    title: eventTitle(event.name),
    description: clip(description, 160),
    canonical: `${origin}${eventPath(event)}`,
    robots: indexableEvent(event, now) ? "index,follow" : "noindex,follow",
    image: socialImage(event, origin),
  };
}

/** Structured data mirrors what the page shows; unknown facts (organizer, performers, end time) are left out. */
export function eventJsonLd(event: EventLike, origin: string, now: number): object {
  const url = `${origin}${eventPath(event)}`;
  const started = event.started || Date.parse(event.startsAt) <= now;
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.name,
    ...(event.description ? { description: event.description } : {}),
    ...(event.imageUrl ? { image: [socialImage(event, origin).url] } : {}),
    url,
    startDate: istIso(Date.parse(event.startsAt)),
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: {
      "@type": "Place",
      name: event.venue,
      address: event.city ? { "@type": "PostalAddress", addressLocality: event.city, addressCountry: "IN" } : event.venue,
    },
    ...(started
      ? {}
      : {
          offers: {
            "@type": "Offer",
            url,
            price: String(event.pricePaise / 100),
            priceCurrency: "INR",
            availability: event.soldOut ? "https://schema.org/SoldOut" : "https://schema.org/InStock",
          },
        }),
  };
}

export function breadcrumbJsonLd(items: { name: string; url: string }[]): object {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, name: item.name, item: item.url })),
  };
}

export function homeMeta(origin: string, query: Record<string, string | undefined>): PageMeta {
  const filtered = Object.values(query).some(Boolean);
  return {
    title: `${SITE.name}: find events and book tickets`,
    description:
      "Browse upcoming concerts, conferences, sports, theatre and comedy. See dates, venues and prices, book up to 10 tickets and get a QR pass for every seat.",
    canonical: `${origin}/`,
    robots: filtered ? "noindex,follow" : "index,follow",
    image: DEFAULT_IMAGE(origin),
  };
}

export function homeJsonLd(origin: string): object[] {
  return [
    { "@context": "https://schema.org", "@type": "Organization", name: SITE.name, url: origin, logo: `${origin}/icons/icon-512.png` },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE.name,
      url: origin,
      potentialAction: {
        "@type": "SearchAction",
        target: { "@type": "EntryPoint", urlTemplate: `${origin}/?q={search_term_string}` },
        "query-input": "required name=search_term_string",
      },
    },
  ];
}

export function categoryMeta(category: keyof typeof CATEGORY_INFO, origin: string, count: number): PageMeta {
  const info = CATEGORY_INFO[category];
  const art = info.art;
  return {
    title: `${info.plural}: upcoming dates, venues and tickets | ${SITE.name}`,
    description: `Browse ${count} upcoming ${info.plural.toLowerCase()} with dates, venues and ticket prices. Book up to 10 tickets and get a QR pass for every seat.`,
    canonical: `${origin}${categoryPath(info.slug)}`,
    robots: count > 0 ? "index,follow" : "noindex,follow",
    image: art
      ? { url: `${origin}/seed/${art}-og.jpg`, alt: `${info.plural} on ${SITE.name}`, width: 1200, height: 630 }
      : DEFAULT_IMAGE(origin),
  };
}

export function cityMeta(name: string, slug: string, origin: string, count: number): PageMeta {
  return {
    title: `Events in ${name}: upcoming dates, venues and tickets | ${SITE.name}`,
    description: `Browse ${count} upcoming ${count === 1 ? "event" : "events"} in ${name} with dates, venues and ticket prices. Book up to 10 tickets and get a QR pass for every seat.`,
    canonical: `${origin}${cityPath(slug)}`,
    robots: count > 0 ? "index,follow" : "noindex,follow",
    image: DEFAULT_IMAGE(origin),
  };
}

export const defaultMeta = DEFAULT_IMAGE;
