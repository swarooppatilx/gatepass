import type { Category } from "./schemas";

export type CategoryInfo = { slug: string; label: string; plural: string; intro: string; art: string | null };

/** One place for category URLs, names and the short editorial blurb shown on each category page. */
export const CATEGORY_INFO: Record<Category, CategoryInfo> = {
  concert: {
    slug: "concerts",
    label: "Concert",
    plural: "Concerts",
    intro: "Live music, from indie gigs and jazz nights to open-air shows. Every listing shows the real date, venue and ticket price.",
    art: "concert",
  },
  conference: {
    slug: "conferences",
    label: "Conference",
    plural: "Conferences",
    intro:
      "Summits, product conferences and pitch nights for people who build things. Book the whole team in one go, up to ten tickets at a time.",
    art: "conference",
  },
  sports: {
    slug: "sports",
    label: "Sports",
    plural: "Sports",
    intro: "Match viewings, races and fan nights. Check the start time and venue, pick your tickets and walk in with a QR pass.",
    art: "sports",
  },
  theatre: {
    slug: "theatre",
    label: "Theatre",
    plural: "Theatre",
    intro: "Stage plays and retellings in the city's theatres. Seats are limited to the hall, so the number you see is what is left.",
    art: "theatre",
  },
  comedy: {
    slug: "comedy",
    label: "Comedy",
    plural: "Comedy",
    intro: "Stand-up and open-mic nights. Tickets are priced per seat and each one gets its own scannable pass.",
    art: "comedy",
  },
  workshop: {
    slug: "workshops",
    label: "Workshop",
    plural: "Workshops",
    intro: "Hands-on classes you can book a place in. Places are small, so the seats left on each page are the real count.",
    art: "workshop",
  },
  festival: {
    slug: "festivals",
    label: "Festival",
    plural: "Festivals",
    intro: "Folk evenings, music festivals and cultural nights. Browse upcoming dates and book before they sell out.",
    art: "festival",
  },
  other: {
    slug: "other-events",
    label: "Other",
    plural: "Other events",
    intro: "Events that do not fit the usual categories. Dates, venues and prices are listed the same way.",
    art: null,
  },
};

export const CATEGORY_LIST = Object.entries(CATEGORY_INFO).map(([value, info]) => ({ value: value as Category, ...info }));

export function categoryFromSlug(slug: string): Category | null {
  return CATEGORY_LIST.find((c) => c.slug === slug)?.value ?? null;
}
