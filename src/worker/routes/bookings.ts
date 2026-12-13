import { Hono } from "hono";
import { type AppEnv, requireUser } from "../middleware";
import { limit } from "../rate-limit";
import { cancelBooking, getOwnBooking, listBookings } from "../services/bookings";
import { bookingCancellation, sendEmail } from "../services/email";

const bookings = new Hono<AppEnv>();
bookings.use("*", requireUser);

bookings.get("/me", async (c) => c.json({ bookings: await listBookings(c.env, c.var.user.id) }));
bookings.get("/:id", async (c) => c.json({ booking: await getOwnBooking(c.env, c.var.user.id, c.req.param("id")) }));

bookings.post("/:id/cancel", limit("cancel", 30, 60), async (c) => {
  await cancelBooking(c.env, c.var.user.id, c.req.param("id"));
  const booking = await getOwnBooking(c.env, c.var.user.id, c.req.param("id"));
  // cancelBooking rejects a repeat cancellation, so reaching here means this call did the cancelling.
  c.executionCtx.waitUntil(sendEmail(c.env, bookingCancellation(c.env, c.var.user, booking)));
  return c.json({ booking });
});

export default bookings;
