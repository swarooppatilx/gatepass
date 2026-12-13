import { Banner, Button, Dialog } from "@cloudflare/kumo";
import { useState } from "react";
import type { BookingDto } from "../../shared/types";
import { errorMessage } from "../lib/api";
import { formatPrice } from "../lib/format";
import { useCancel } from "../lib/queries";

export const canCancel = (b: BookingDto) => b.status === "confirmed" && !b.event.started && b.tickets.every((t) => t.status === "issued");

export function CancelBookingButton({ booking }: { booking: BookingDto }) {
  const [open, setOpen] = useState(false);
  const cancel = useCancel();

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        render={(p) => (
          <Button {...p} variant="secondary-destructive" size="sm">
            Cancel booking
          </Button>
        )}
      />
      <Dialog size="sm" className="flex flex-col gap-4 p-6">
        <Dialog.Title className="text-lg font-semibold">Cancel this booking?</Dialog.Title>
        <Dialog.Description className="text-kumo-subtle">
          {booking.quantity} ticket{booking.quantity > 1 ? "s" : ""} for {booking.event.name} ({formatPrice(booking.totalPricePaise)}) will
          be cancelled and the seats released. This can't be undone.
        </Dialog.Description>
        {cancel.isError && <Banner variant="error" title={errorMessage(cancel.error)} />}
        <div className="flex justify-end gap-2">
          <Dialog.Close
            render={(p) => (
              <Button {...p} variant="secondary">
                Keep booking
              </Button>
            )}
          />
          <Button
            variant="destructive"
            loading={cancel.isPending}
            onClick={() => cancel.mutate(booking.id, { onSuccess: () => setOpen(false) })}
          >
            Yes, cancel
          </Button>
        </div>
      </Dialog>
    </Dialog.Root>
  );
}
