import { Hono } from "hono";
import { type AppEnv, requireUser } from "../middleware";
import { cancelBooking, getOwnBooking, listBookings } from "../services/bookings";

const bookings = new Hono<AppEnv>();
bookings.use("*", requireUser);

bookings.get("/me", async (c) => c.json({ bookings: await listBookings(c.env, c.var.user.id) }));
bookings.get("/:id", async (c) => c.json({ booking: await getOwnBooking(c.env, c.var.user.id, c.req.param("id")) }));

bookings.post("/:id/cancel", async (c) => {
  await cancelBooking(c.env, c.var.user.id, c.req.param("id"));
  return c.json({ booking: await getOwnBooking(c.env, c.var.user.id, c.req.param("id")) });
});

export default bookings;
