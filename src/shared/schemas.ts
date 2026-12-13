import { z } from "zod";

export const CATEGORIES = ["concert", "conference", "sports", "theatre", "comedy", "workshop", "festival", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export const MAX_TICKETS_PER_BOOKING = 10;

const eventFields = {
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,24}$/, "Code must be 2-24 characters: letters, digits or hyphens"),
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().max(4000).default(""),
  venue: z.string().trim().min(2).max(160),
  city: z.string().trim().max(80).optional(),
  category: z.enum(CATEGORIES),
  startsAt: z.iso.datetime({ offset: true }).transform((s) => Date.parse(s)),
  pricePaise: z.number().int().min(0).max(100_000_000),
};

export const createEventSchema = z.object({
  ...eventFields,
  totalSeats: z.number().int().min(1).max(100_000),
});
// Seat counts change only through add-seats, so inventory is never overwritten by an edit.
export const updateEventSchema = z.object(eventFields);
export const addSeatsSchema = z.object({ seats: z.number().int().min(1).max(100_000) });

export const bookSchema = z.object({
  tickets: z.number().int().min(1).max(MAX_TICKETS_PER_BOOKING),
});

const optionalInt = z.coerce.number().int().min(0);
export const searchSchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.enum(CATEGORIES).optional(),
  city: z.string().trim().max(80).optional(),
  from: z.iso
    .datetime({ offset: true })
    .transform((s) => Date.parse(s))
    .optional(),
  to: z.iso
    .datetime({ offset: true })
    .transform((s) => Date.parse(s))
    .optional(),
  minPrice: optionalInt.optional(),
  maxPrice: optionalInt.optional(),
  sort: z.enum(["date", "price_asc", "price_desc"]).default("date"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const checkInSchema = z.object({
  credential: z.string().min(10).max(200),
  eventId: z.string().min(1).max(64),
});

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type SearchParams = z.infer<typeof searchSchema>;

/** Length is what matters for password strength; the server enforces the same limits Better Auth is configured with. */
export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;
