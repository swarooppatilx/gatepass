import { type Context, Hono } from "hono";
import { addSeatsSchema, bookSchema, createEventSchema, searchSchema, updateEventSchema } from "../../shared/schemas";
import { AppError } from "../errors";
import { type AppEnv, requireRole, requireUser } from "../middleware";
import { limit } from "../rate-limit";
import { bookTickets, getOwnBooking } from "../services/bookings";
import { bookingConfirmation, sendEmail } from "../services/email";
import { addSeats, createEvent, deleteEvent, getEvent, searchEvents, toEventDto, updateEvent } from "../services/events";
import { jsonBody, parse } from "../validate";

const events = new Hono<AppEnv>();
const adminOnly = [requireUser, requireRole("admin"), limit("admin-write", 120, 60)] as const;

const list = async (c: Context<AppEnv>) => c.json(await searchEvents(c.env, parse(searchSchema, c.req.query())));

events.get("/", list);
events.get("/search", list); // must precede /:id
events.get("/:id", async (c) => c.json({ event: toEventDto(await getEvent(c.env, c.req.param("id"))) }));

events.post("/", ...adminOnly, async (c) => {
  const input = parse(createEventSchema, await jsonBody(c.req.raw));
  return c.json({ event: toEventDto(await createEvent(c.env, input)) }, 201);
});

events.put("/:id", ...adminOnly, async (c) => {
  const input = parse(updateEventSchema, await jsonBody(c.req.raw));
  return c.json({ event: toEventDto(await updateEvent(c.env, c.req.param("id"), input)) });
});

events.delete("/:id", ...adminOnly, async (c) => {
  await deleteEvent(c.env, c.req.param("id"));
  return c.body(null, 204);
});

events.post("/:id/add-seats", ...adminOnly, async (c) => {
  const { seats } = parse(addSeatsSchema, await jsonBody(c.req.raw));
  return c.json({ event: toEventDto(await addSeats(c.env, c.req.param("id"), seats)) });
});

events.post("/:id/book", requireUser, limit("book", 30, 60), async (c) => {
  const key = c.req.header("idempotency-key");
  if (!key || key.length > 128)
    throw new AppError(400, "IDEMPOTENCY_KEY_REQUIRED", "An Idempotency-Key header (max 128 chars) is required");
  const { tickets } = parse(bookSchema, await jsonBody(c.req.raw));
  const { bookingId, created } = await bookTickets(c.env, {
    userId: c.var.user.id,
    eventId: c.req.param("id"),
    quantity: tickets,
    idempotencyKey: key,
  });
  const booking = await getOwnBooking(c.env, c.var.user.id, bookingId);
  // Only a newly created booking is announced; an idempotent retry must not send a second email.
  if (created) c.executionCtx.waitUntil(sendEmail(c.env, bookingConfirmation(c.env, c.var.user, booking)));
  return c.json({ booking }, created ? 201 : 200);
});

export default events;
