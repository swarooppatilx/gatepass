import { usePrivateMeta } from "@/lib/pageMeta";
import { Banner, Empty, LinkButton, Loader, Text } from "@cloudflare/kumo";
import { useLocation, useNavigate, useParams } from "react-router";
import { CancelBookingButton, canCancel } from "../components/CancelBooking";
import { AddToCalendar } from "../components/AddToCalendar";
import { Poster } from "../components/Poster";
import { TicketPass } from "../components/TicketPass";
import { errorMessage } from "../lib/api";
import { formatDateTime, formatPrice } from "../lib/format";
import { useBooking } from "../lib/queries";
import { BookingStatus } from "./Bookings";

export function BookingDetail() {
  usePrivateMeta("Booking");
  const { id = "" } = useParams();
  const { data: booking, isPending, error } = useBooking(id);
  const navigate = useNavigate();
  const justBooked = (useLocation().state as { justBooked?: boolean } | null)?.justBooked;

  if (isPending)
    return (
      <div className="flex justify-center py-24">
        <Loader size="lg" />
      </div>
    );
  if (error || !booking)
    return (
      <Empty title="Booking not found" description={errorMessage(error)} contents={<LinkButton href="/bookings">My tickets</LinkButton>} />
    );

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      {justBooked && booking.status === "confirmed" && (
        <Banner
          variant="default"
          title="You're booked!"
          description="Show a QR code below at the gate. Each pass admits one person, once."
        />
      )}
      <div className="h-40 overflow-hidden rounded-xl sm:h-52">
        <Poster event={booking.event} />
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-3xl font-bold tracking-tight">{booking.event.name}</h1>
          <BookingStatus booking={booking} />
        </div>
        <Text variant="secondary">
          {formatDateTime(booking.event.startsAt)} · {booking.event.venue}
        </Text>
        <Text variant="secondary" size="sm">
          {booking.quantity} ticket{booking.quantity > 1 ? "s" : ""} · {formatPrice(booking.unitPricePaise)} each · total{" "}
          {formatPrice(booking.totalPricePaise)}
        </Text>
        {booking.status === "confirmed" && !booking.event.started && (
          <div className="pt-1">
            <AddToCalendar event={booking.event} />
          </div>
        )}
      </div>
      <ul className="flex flex-col gap-4">
        {booking.tickets.map((t, i) => (
          <li key={t.id}>
            <TicketPass ticket={t} booking={booking} index={i} />
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-3">
        <LinkButton
          href="/bookings"
          variant="secondary"
          onClick={(e) => {
            e.preventDefault();
            navigate("/bookings");
          }}
        >
          All bookings
        </LinkButton>
        {canCancel(booking) && <CancelBookingButton booking={booking} />}
      </div>
    </div>
  );
}
