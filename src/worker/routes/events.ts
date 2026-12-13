import { type Context, Hono } from "hono";
import { addSeatsSchema, createEventSchema, searchSchema, updateEventSchema } from "../../shared/schemas";
import { type AppEnv, requireRole, requireUser } from "../middleware";
import { addSeats, createEvent, deleteEvent, getEvent, searchEvents, toEventDto, updateEvent } from "../services/events";
import { jsonBody, parse } from "../validate";

const events = new Hono<AppEnv>();
const adminOnly = [requireUser, requireRole("admin")] as const;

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

export default events;
