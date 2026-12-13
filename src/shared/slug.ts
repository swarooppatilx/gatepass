/** Lowercase ASCII words joined by hyphens. Input is treated as untrusted text, never as markup. */
export function slugify(input: string, max = 60): string {
  const slug = input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
  return slug || "event";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHORT_SUFFIX = /-([0-9a-f]{8})$/;

/** The first UUID group: 32 bits of the event id, unique in the database, and stable when the name changes. */
export const shortId = (id: string) => id.slice(0, 8).toLowerCase();

export const eventSlug = (event: { id: string; name: string }) => `${slugify(event.name)}-${shortId(event.id)}`;
export const eventPath = (event: { id: string; name: string }) => `/events/${eventSlug(event)}`;
export const categoryPath = (slug: string) => `/categories/${slug}`;
export const cityPath = (slug: string) => `/cities/${slug}`;

export type EventParam = { kind: "uuid"; id: string } | { kind: "short"; short: string };

/** Accepts `name-1a2b3c4d` and bare UUIDs (older links); anything else is not an event reference. */
export function parseEventParam(param: string): EventParam | null {
  const value = param.toLowerCase();
  if (UUID.test(value)) return { kind: "uuid", id: value };
  const match = SHORT_SUFFIX.exec(value);
  if (match?.[1] && /^[a-z0-9-]+$/.test(value)) return { kind: "short", short: match[1] };
  return null;
}
