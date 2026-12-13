import { Badge } from "@cloudflare/kumo";
import { MapPinIcon } from "@phosphor-icons/react";
import { Link } from "react-router";
import { eventPath } from "../../shared/slug";
import type { EventDto } from "../../shared/types";
import { formatDateTime, formatPrice } from "../lib/format";
import { Poster } from "./Poster";

export function AvailabilityBadge({ event }: { event: EventDto }) {
  if (event.started) return <Badge variant="neutral">Started</Badge>;
  if (event.soldOut) return <Badge variant="destructive">Sold out</Badge>;
  if (event.availableSeats <= 10) return <Badge variant="warning">{event.availableSeats} left</Badge>;
  return null;
}

/** Image first, then date, title, place and price in a quiet column: the artwork carries the card, not a frame around it. */
/** Titles are h2 under a page heading; pass "h3" when the card sits inside a section that has its own h2. */
export function EventCard({ event, heading: Heading = "h2" }: { event: EventDto; heading?: "h2" | "h3" }) {
  return (
    <Link to={eventPath(event)} className="group flex flex-col gap-3 rounded-xl focus-visible:outline-2">
      <div className="aspect-[16/10] overflow-hidden rounded-xl ring-1 ring-kumo-hairline">
        <Poster event={event} className="transition duration-300 group-hover:scale-[1.02]" />
      </div>
      <div className="flex flex-col gap-0.5">
        <p className="m-0 text-sm text-kumo-subtle">
          {formatDateTime(event.startsAt)}
          {event.isSeed && (
            <>
              {" · "}
              <span>Sample</span>
            </>
          )}
        </p>
        <Heading className="m-0 line-clamp-2 text-lg font-semibold leading-snug text-balance group-hover:underline">{event.name}</Heading>
        <p className="m-0 flex items-center gap-1 text-sm text-kumo-subtle">
          <MapPinIcon className="size-4 shrink-0" aria-hidden />
          <span className="truncate">{event.venue}</span>
        </p>
        <p className="m-0 mt-1 text-sm">
          <span className="font-medium">{formatPrice(event.pricePaise)}</span>
          <AvailabilityNote event={event} />
        </p>
      </div>
    </Link>
  );
}

function AvailabilityNote({ event }: { event: EventDto }) {
  const note = event.started
    ? { text: "Started", tone: "text-kumo-subtle" }
    : event.soldOut
      ? { text: "Sold out", tone: "text-kumo-danger" }
      : event.availableSeats <= 10
        ? { text: `${event.availableSeats} left`, tone: "text-kumo-warning" }
        : null;
  if (!note) return null;
  return (
    <>
      {" · "}
      <span className={note.tone}>{note.text}</span>
    </>
  );
}
