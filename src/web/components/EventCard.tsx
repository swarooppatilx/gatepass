import { Badge, Text } from "@cloudflare/kumo";
import { MapPinIcon } from "@phosphor-icons/react";
import { Link } from "react-router";
import { eventPath } from "../../shared/slug";
import type { EventDto } from "../../shared/types";
import { CATEGORY_LABEL, formatDateTime, formatPrice } from "../lib/format";
import { Poster } from "./Poster";

export function AvailabilityBadge({ event }: { event: EventDto }) {
  if (event.started) return <Badge variant="neutral">Started</Badge>;
  if (event.soldOut) return <Badge variant="destructive">Sold out</Badge>;
  if (event.availableSeats <= 10) return <Badge variant="warning">{event.availableSeats} left</Badge>;
  return null;
}

export function EventCard({ event }: { event: EventDto }) {
  return (
    <Link
      to={eventPath(event)}
      className="group flex flex-col overflow-hidden rounded-xl bg-kumo-base ring ring-kumo-hairline transition hover:ring-kumo-line focus-visible:outline-2"
    >
      <div className="aspect-[16/10] overflow-hidden">
        <Poster event={event} className="transition duration-300 group-hover:scale-[1.03]" />
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <Text variant="secondary" size="xs" bold>
            {CATEGORY_LABEL[event.category]?.toUpperCase()}
          </Text>
          <div className="flex items-center gap-1.5">
            {event.isSeed && <Badge variant="outline">Sample</Badge>}
            <AvailabilityBadge event={event} />
          </div>
        </div>
        <h3 className="text-lg font-semibold leading-snug">{event.name}</h3>
        <div className="flex flex-col gap-1 text-kumo-subtle">
          <Text variant="secondary" size="sm">
            {formatDateTime(event.startsAt)}
          </Text>
          <span className="flex items-center gap-1 text-sm">
            <MapPinIcon className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{event.venue}</span>
          </span>
        </div>
        <div className="mt-auto pt-2">
          <Text bold>{formatPrice(event.pricePaise)}</Text>
        </div>
      </div>
    </Link>
  );
}
