import { usePrivateMeta } from "@/lib/pageMeta";
import { Badge, Button, Empty, LinkButton, Loader, Tabs, Text } from "@cloudflare/kumo";
import { TicketIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { useNavigate } from "react-router";
import type { BookingDto } from "../../shared/types";
import { CancelBookingButton, canCancel } from "../components/CancelBooking";
import { Poster } from "../components/Poster";
import { errorMessage } from "../lib/api";
import { formatDateTime, formatPrice } from "../lib/format";
import { useBookings } from "../lib/queries";
import { type BookingGroup, GROUP_LABEL, groupBookings } from "@/lib/booking-groups";

export function BookingStatus({ booking }: { booking: BookingDto }) {
  if (booking.status === "cancelled") return <Badge variant="destructive">Cancelled</Badge>;
  if (booking.event.started) return <Badge variant="neutral">Event started</Badge>;
  return <Badge variant="success">Confirmed</Badge>;
}

export function Bookings() {
  usePrivateMeta("My tickets");
  const { data, isPending, error, refetch } = useBookings();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState<BookingGroup | null>(null);
  const groups = data ? groupBookings(data) : null;
  // Open on what's coming; if nothing is, open on the first group that has bookings rather than an empty tab.
  const tab =
    chosen ??
    (groups && groups.upcoming.length === 0 ? (["past", "cancelled"] as const).find((g) => groups[g].length > 0) : null) ??
    "upcoming";
  const shown = groups?.[tab] ?? [];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">My tickets</h1>
      {isPending ? (
        <div className="flex justify-center py-20">
          <Loader size="lg" />
        </div>
      ) : error ? (
        <Empty
          title="Couldn't load your bookings"
          description={errorMessage(error)}
          contents={<Button onClick={() => refetch()}>Retry</Button>}
        />
      ) : data.length === 0 ? (
        <Empty
          icon={<TicketIcon size={40} />}
          title="No bookings yet"
          description="Your tickets will show up here once you book an event."
          contents={
            <LinkButton
              href="/"
              variant="primary"
              onClick={(e) => {
                e.preventDefault();
                navigate("/");
              }}
            >
              Browse events
            </LinkButton>
          }
        />
      ) : (
        <>
          <Tabs
            variant="underline"
            value={tab}
            onValueChange={(v) => setChosen(v as BookingGroup)}
            tabs={(["upcoming", "past", "cancelled"] as const).map((g) => ({
              value: g,
              label: `${GROUP_LABEL[g]} (${groups?.[g].length ?? 0})`,
            }))}
          />
          {shown.length === 0 ? (
            <Empty size="sm" title={`No ${GROUP_LABEL[tab].toLowerCase()} bookings`} />
          ) : (
            <ul className="flex flex-col divide-y divide-kumo-hairline overflow-hidden rounded-xl bg-kumo-base ring ring-kumo-hairline">
              {shown.map((b) => (
                <li key={b.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4">
                  <div className="h-28 shrink-0 overflow-hidden rounded-lg sm:h-20 sm:w-36">
                    <Poster event={b.event} />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-semibold leading-snug truncate">{b.event.name}</h2>
                      <BookingStatus booking={b} />
                    </div>
                    <Text variant="secondary" size="sm">
                      {formatDateTime(b.event.startsAt)} · {b.event.venue}
                    </Text>
                    <Text variant="secondary" size="sm">
                      {b.quantity} ticket{b.quantity > 1 ? "s" : ""} · {formatPrice(b.totalPricePaise)} · booked{" "}
                      {formatDateTime(b.bookedAt)}
                    </Text>
                  </div>
                  <div className="flex items-center gap-2">
                    <LinkButton
                      href={`/bookings/${b.id}`}
                      variant="secondary"
                      size="sm"
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(`/bookings/${b.id}`);
                      }}
                    >
                      {b.status === "confirmed" ? "View tickets" : "Details"}
                    </LinkButton>
                    {canCancel(b) && <CancelBookingButton booking={b} />}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
