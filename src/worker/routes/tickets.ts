import { Hono } from "hono";
import { checkInSchema } from "../../shared/schemas";
import { type AppEnv, requireRole, requireUser } from "../middleware";
import { limit } from "../rate-limit";
import { eventOverview, eventTickets } from "../services/admin";
import { ADMISSION_WINDOW_MS, checkInTicket, verifyTicket } from "../services/checkin";
import { listAdmissionEvents, listAllEvents } from "../services/events";
import { jsonBody, parse } from "../validate";

const staffOnly = [requireUser, requireRole("staff", "admin")] as const;
// A gate scanner is legitimately busy, but a stolen staff session should not be able to guess credentials unthrottled.
const scan = [...staffOnly, limit("scan", 240, 60)] as const;

export const checkIn = new Hono<AppEnv>();
checkIn.post("/", ...scan, async (c) => {
  const { credential, eventId } = parse(checkInSchema, await jsonBody(c.req.raw));
  return c.json(await checkInTicket(c.env, credential, eventId, c.var.user.id));
});

checkIn.get("/events", ...staffOnly, async (c) => c.json({ events: await listAdmissionEvents(c.env, ADMISSION_WINDOW_MS) }));

export const tickets = new Hono<AppEnv>();
tickets.post("/verify", ...scan, async (c) => {
  const { credential, eventId } = parse(checkInSchema, await jsonBody(c.req.raw));
  return c.json(await verifyTicket(c.env, credential, eventId));
});

export const admin = new Hono<AppEnv>();
admin.use("*", requireUser, requireRole("admin"));
admin.get("/events", async (c) => c.json({ events: await listAllEvents(c.env) }));
admin.get("/events/:id/overview", async (c) => c.json(await eventOverview(c.env, c.req.param("id"))));
admin.get("/events/:id/tickets", async (c) => c.json({ tickets: await eventTickets(c.env, c.req.param("id")) }));
