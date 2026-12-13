import { and, asc, desc, eq, gt, gte, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { CreateEventInput, SearchParams, UpdateEventInput } from "../../shared/schemas";
import type { EventDto } from "../../shared/types";
import { CATEGORY_INFO, CATEGORY_LIST } from "../../shared/categories";
import { parseEventParam, slugify } from "../../shared/slug";
import { events } from "../db/schema";
import { AppError } from "../errors";
import { destroyAsset } from "./cloudinary";
import { isConstraintError } from "../validate";

type EventRow = typeof events.$inferSelect;

export function toEventDto(row: EventRow, now = Date.now()): EventDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    venue: row.venue,
    city: row.city,
    category: row.category as EventDto["category"], // CHECK-less column: validated on write by createEventSchema
    startsAt: new Date(row.startsAt).toISOString(),
    pricePaise: row.pricePaise,
    totalSeats: row.totalSeats,
    availableSeats: row.availableSeats,
    soldOut: row.availableSeats === 0,
    started: row.startsAt <= now,
    imageUrl: row.imageUrl,
    isSeed: row.isSeed,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

const codeTaken = () => new AppError(409, "EVENT_CODE_TAKEN", "An event with this code already exists");
const notFound = () => new AppError(404, "EVENT_NOT_FOUND", "Event not found");

const ORDER = {
  date: [asc(events.startsAt)],
  price_asc: [asc(events.pricePaise), asc(events.startsAt)],
  price_desc: [desc(events.pricePaise), asc(events.startsAt)],
} as const;

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function searchEvents(env: Env, p: SearchParams, now = Date.now()) {
  const db = drizzle(env.DB);
  const like = p.q ? `%${escapeLike(p.q)}%` : null;
  const where = and(
    gt(events.startsAt, now), // past events are never listed
    like
      ? sql`(${events.name} LIKE ${like} ESCAPE '\\' OR ${events.venue} LIKE ${like} ESCAPE '\\' OR ${events.code} LIKE ${like} ESCAPE '\\')`
      : undefined,
    p.category ? eq(events.category, p.category) : undefined,
    p.city ? sql`lower(${events.city}) = lower(${p.city})` : undefined,
    p.from !== undefined ? gte(events.startsAt, p.from) : undefined,
    p.to !== undefined ? lte(events.startsAt, p.to) : undefined,
    p.minPrice !== undefined ? gte(events.pricePaise, p.minPrice) : undefined,
    p.maxPrice !== undefined ? lte(events.pricePaise, p.maxPrice) : undefined,
  );
  const [rows, count] = await Promise.all([
    db
      .select()
      .from(events)
      .where(where)
      .orderBy(...ORDER[p.sort], asc(events.id))
      .limit(p.limit)
      .offset((p.page - 1) * p.limit),
    db.select({ n: sql<number>`count(*)` }).from(events).where(where),
  ]);
  return { events: rows.map((r) => toEventDto(r, now)), total: count[0]?.n ?? 0, page: p.page, limit: p.limit };
}

/** `ref` is an event URL segment: `name-1a2b3c4d` (only the short id counts) or a bare UUID from older links. */
export async function getEvent(env: Env, ref: string) {
  const parsed = parseEventParam(ref);
  if (!parsed) throw notFound();
  const where = parsed.kind === "uuid" ? eq(events.id, parsed.id) : sql`substr(${events.id}, 1, 8) = ${parsed.short}`;
  const [row] = await drizzle(env.DB).select().from(events).where(where);
  if (!row) throw notFound();
  return row;
}

/** Upcoming-event counts that drive category and city discovery; empty categories and cities simply do not appear. */
export async function discover(env: Env, now = Date.now()) {
  const db = drizzle(env.DB);
  const [byCategory, byCity] = await Promise.all([
    db
      .select({ category: events.category, n: sql<number>`count(*)` })
      .from(events)
      .where(gt(events.startsAt, now))
      .groupBy(events.category),
    db
      .select({ city: events.city, n: sql<number>`count(*)` })
      .from(events)
      .where(and(gt(events.startsAt, now), sql`${events.city} IS NOT NULL AND ${events.city} <> ''`))
      .groupBy(events.city),
  ]);
  const categories = CATEGORY_LIST.flatMap((c) => {
    const count = byCategory.find((r) => r.category === c.value)?.n ?? 0;
    return count > 0 ? [{ category: c.value, slug: c.slug, label: c.label, plural: CATEGORY_INFO[c.value].plural, count }] : [];
  });
  // "Pune" and "pune" are one city: merge by slug and keep the first spelling seen.
  const merged = new Map<string, { name: string; slug: string; count: number }>();
  for (const { city, n } of byCity) {
    if (!city) continue;
    const slug = slugify(city);
    const entry = merged.get(slug);
    if (entry) entry.count += n;
    else merged.set(slug, { name: city, slug, count: n });
  }
  const cities = [...merged.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { categories, cities };
}

export async function createEvent(env: Env, input: CreateEventInput, now = Date.now()) {
  if (input.startsAt <= now) throw new AppError(400, "VALIDATION_ERROR", "Event must start in the future");
  const id = crypto.randomUUID();
  try {
    await drizzle(env.DB)
      .insert(events)
      .values({
        id,
        code: input.code,
        name: input.name,
        description: input.description,
        venue: input.venue,
        city: input.city || null,
        category: input.category,
        startsAt: input.startsAt,
        pricePaise: input.pricePaise,
        totalSeats: input.totalSeats,
        availableSeats: input.totalSeats,
        createdAt: now,
        updatedAt: now,
      });
  } catch (err) {
    if (isConstraintError(err, "events.code")) throw codeTaken();
    throw err;
  }
  return getEvent(env, id);
}

export async function updateEvent(env: Env, id: string, input: UpdateEventInput) {
  try {
    const updated = await drizzle(env.DB)
      .update(events)
      .set({
        code: input.code,
        name: input.name,
        description: input.description,
        venue: input.venue,
        // An edit that does not mention the city leaves it alone; an empty string clears it.
        ...(input.city === undefined ? {} : { city: input.city || null }),
        category: input.category,
        startsAt: input.startsAt,
        pricePaise: input.pricePaise,
        updatedAt: Date.now(),
      })
      .where(eq(events.id, id))
      .returning();
    if (!updated[0]) throw notFound();
    return updated[0];
  } catch (err) {
    if (isConstraintError(err, "events.code")) throw codeTaken();
    throw err;
  }
}

/** Atomic increment: total and available move together, so available <= total always holds. */
export async function addSeats(env: Env, id: string, seats: number) {
  const updated = await drizzle(env.DB)
    .update(events)
    .set({
      totalSeats: sql`${events.totalSeats} + ${seats}`,
      availableSeats: sql`${events.availableSeats} + ${seats}`,
      updatedAt: Date.now(),
    })
    .where(eq(events.id, id))
    .returning();
  if (!updated[0]) throw notFound();
  return updated[0];
}

export async function deleteEvent(env: Env, id: string) {
  const event = await getEvent(env, id);
  try {
    await drizzle(env.DB).delete(events).where(eq(events.id, id));
  } catch (err) {
    // bookings/tickets reference the event; history must not be orphaned
    if (isConstraintError(err, "FOREIGN KEY")) throw new AppError(409, "EVENT_HAS_BOOKINGS", "Events with bookings cannot be deleted");
    throw err;
  }
  if (event.imageKey) await destroyAsset(env, event.imageKey);
}

/** Stores a verified image and reports the asset it replaced so the caller can clean it up. */
export async function setEventImage(env: Env, id: string, image: { key: string; url: string }) {
  const previous = await getEvent(env, id);
  const [updated] = await drizzle(env.DB)
    .update(events)
    .set({ imageKey: image.key, imageUrl: image.url, updatedAt: Date.now() })
    .where(eq(events.id, id))
    .returning();
  return { event: updated ?? previous, previousKey: previous.imageKey };
}

/** Events the gate can still admit for: started less than `windowMs` ago, or in the future. */
export async function listAdmissionEvents(env: Env, windowMs: number, now = Date.now()) {
  const rows = await drizzle(env.DB)
    .select()
    .from(events)
    .where(gt(events.startsAt, now - windowMs))
    .orderBy(asc(events.startsAt))
    .limit(100);
  return rows.map((r) => toEventDto(r, now));
}

/** Admin view: every event regardless of date, newest first. */
export async function listAllEvents(env: Env, now = Date.now()) {
  const rows = await drizzle(env.DB).select().from(events).orderBy(desc(events.startsAt)).limit(200);
  return rows.map((r) => toEventDto(r, now));
}
