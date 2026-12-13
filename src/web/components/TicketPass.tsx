import { Badge, Text } from "@cloudflare/kumo";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import type { BookingDto, TicketDto } from "../../shared/types";
import { formatDateTime } from "../lib/format";

const STATUS: Record<TicketDto["status"], { label: string; variant: "success" | "neutral" | "destructive" }> = {
  issued: { label: "Valid", variant: "success" },
  checked_in: { label: "Checked in", variant: "neutral" },
  cancelled: { label: "Cancelled", variant: "destructive" },
};

/** The QR carries only the opaque credential; the server decides whether it admits anyone. */
function Qr({ value, dimmed }: { value: string; dimmed: boolean }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let live = true;
    QRCode.toString(value, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then((s) => live && setSvg(s));
    return () => {
      live = false;
    };
  }, [value]);
  return (
    <div
      role="img"
      aria-label="Ticket QR code"
      className={`size-44 rounded-lg bg-white p-2 [&>svg]:size-full ${dimmed ? "opacity-30" : ""}`}
      // The SVG string comes from our own QR encoder, never from user markup.
      // biome-ignore lint/security/noDangerouslySetInnerHtml: see above
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

export function TicketPass({ ticket, booking, index }: { ticket: TicketDto; booking: BookingDto; index: number }) {
  const s = STATUS[ticket.status];
  return (
    <article className="flex flex-col overflow-hidden rounded-xl bg-kumo-base ring ring-kumo-hairline sm:flex-row">
      <div className="flex flex-1 flex-col gap-2 p-5">
        <div className="flex items-center gap-2">
          <Badge variant={s.variant}>{s.label}</Badge>
          <Text variant="secondary" size="xs">
            Pass {index + 1} of {booking.quantity}
          </Text>
        </div>
        <h3 className="text-lg font-semibold leading-snug">{booking.event.name}</h3>
        <Text variant="secondary" size="sm">
          {formatDateTime(booking.event.startsAt)} · {booking.event.venue}
        </Text>
        <span className="font-mono text-xs text-kumo-subtle mt-auto">{ticket.id.slice(0, 8).toUpperCase()}</span>
        {ticket.checkedInAt && (
          <Text variant="secondary" size="xs">
            Used {formatDateTime(ticket.checkedInAt)}
          </Text>
        )}
      </div>
      <div className="flex items-center justify-center border-t border-dashed border-kumo-line bg-kumo-tint p-4 sm:border-t-0 sm:border-l">
        <Qr value={ticket.credential} dimmed={ticket.status !== "issued"} />
      </div>
    </article>
  );
}
