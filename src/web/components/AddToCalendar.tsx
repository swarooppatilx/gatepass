import { Button } from "@cloudflare/kumo";
import { CalendarPlusIcon } from "@phosphor-icons/react";
import { eventIcs } from "../../shared/calendar";
import type { EventDto } from "../../shared/types";

/** Builds the .ics in the browser from data the page already has, so it needs no extra request. */
export function AddToCalendar({ event }: { event: Pick<EventDto, "id" | "name" | "venue" | "startsAt" | "description"> }) {
  function download() {
    const url = URL.createObjectURL(new Blob([eventIcs(event)], { type: "text/calendar" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "event.ics";
    link.click();
    URL.revokeObjectURL(url);
  }
  return (
    <Button variant="secondary" size="sm" icon={CalendarPlusIcon} onClick={download}>
      Add to calendar
    </Button>
  );
}
