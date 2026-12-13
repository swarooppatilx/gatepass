import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// All timestamps are UTC. Better Auth tables use Date-mode columns (what its adapter expects);
// application tables store plain epoch milliseconds so SQL can compare them with a bound `Date.now()`.

// ---- Better Auth ----------------------------------------------------------------------------
export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  // Random seed for the generated profile picture; deliberately unrelated to the id or email so it can be shown to others.
  avatarSeed: text("avatar_seed"),
  role: text("role", { enum: ["user", "staff", "admin"] })
    .notNull()
    .default("user"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

// Better Auth's database-backed rate limiter: in-memory counters are useless across Worker isolates.
export const rateLimit = sqliteTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: integer("last_request").notNull(),
});

// ---- Domain ---------------------------------------------------------------------------------
export const events = sqliteTable(
  "events",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    venue: text("venue").notNull(),
    city: text("city"),
    category: text("category").notNull(),
    startsAt: integer("starts_at").notNull(),
    pricePaise: integer("price_paise").notNull(),
    totalSeats: integer("total_seats").notNull(),
    availableSeats: integer("available_seats").notNull(),
    // Cloudinary asset id (used for deletion) and its verified delivery URL.
    imageKey: text("image_key"),
    imageUrl: text("image_url"),
    isSeed: integer("is_seed", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull().default(0),
  },
  (t) => [
    check("events_price_nonneg", sql`${t.pricePaise} >= 0`),
    check("events_seats_valid", sql`${t.availableSeats} >= 0 AND ${t.availableSeats} <= ${t.totalSeats}`),
    index("events_starts_at_idx").on(t.startsAt),
    index("events_category_starts_idx").on(t.category, t.startsAt),
    index("events_city_starts_idx").on(t.city, t.startsAt),
  ],
);

export const bookings = sqliteTable(
  "bookings",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id),
    quantity: integer("quantity").notNull(),
    // Immutable snapshot of the price at booking time; later event edits never touch it.
    unitPricePaise: integer("unit_price_paise").notNull(),
    totalPricePaise: integer("total_price_paise").notNull(),
    status: text("status", { enum: ["confirmed", "cancelled"] })
      .notNull()
      .default("confirmed"),
    idempotencyKey: text("idempotency_key").notNull(),
    // Hash of (eventId, quantity): a retry must repeat the original request exactly.
    requestHash: text("request_hash").notNull(),
    bookedAt: integer("booked_at").notNull(),
    cancelledAt: integer("cancelled_at"),
  },
  (t) => [
    check("bookings_quantity_positive", sql`${t.quantity} >= 1`),
    check("bookings_total_matches", sql`${t.totalPricePaise} = ${t.unitPricePaise} * ${t.quantity}`),
    check("bookings_cancel_consistent", sql`(${t.status} = 'cancelled') = (${t.cancelledAt} IS NOT NULL)`),
    uniqueIndex("bookings_user_idempotency_uq").on(t.userId, t.idempotencyKey),
    index("bookings_user_booked_idx").on(t.userId, t.bookedAt),
    index("bookings_event_idx").on(t.eventId),
  ],
);

export const tickets = sqliteTable(
  "tickets",
  {
    id: text("id").primaryKey(),
    bookingId: text("booking_id")
      .notNull()
      .references(() => bookings.id),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id),
    // SHA-256 of the QR credential; the credential itself is re-derivable only with TICKET_SECRET.
    credentialHash: text("credential_hash").notNull().unique(),
    status: text("status", { enum: ["issued", "checked_in", "cancelled"] })
      .notNull()
      .default("issued"),
    createdAt: integer("created_at").notNull(),
    checkedInAt: integer("checked_in_at"),
  },
  (t) => [
    check("tickets_checkin_consistent", sql`(${t.status} = 'checked_in') = (${t.checkedInAt} IS NOT NULL)`),
    index("tickets_booking_idx").on(t.bookingId),
    index("tickets_event_status_idx").on(t.eventId, t.status),
  ],
);

// Append-only audit of successful admissions. The unique ticket_id is a second guard against double redemption.
export const checkIns = sqliteTable(
  "check_ins",
  {
    id: text("id").primaryKey(),
    ticketId: text("ticket_id")
      .notNull()
      .unique()
      .references(() => tickets.id),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id),
    scannedBy: text("scanned_by")
      .notNull()
      .references(() => user.id),
    scannedAt: integer("scanned_at").notNull(),
  },
  (t) => [index("check_ins_event_idx").on(t.eventId)],
);
