import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { sampleEvent } from "../test/render";
import { TicketPass } from "./TicketPass";

const booking = {
  id: "b1",
  eventId: "e1",
  quantity: 2,
  unitPricePaise: 1,
  totalPricePaise: 2,
  status: "confirmed",
  bookedAt: "",
  cancelledAt: null,
  event: sampleEvent(),
  tickets: [],
} as never;

describe("TicketPass", () => {
  it("renders a QR for a valid pass with its position in the booking", async () => {
    const { container } = render(
      <TicketPass
        booking={booking}
        index={0}
        ticket={{ id: "abcdef12-0000", status: "issued", checkedInAt: null, credential: "TKT1.abc.def" }}
      />,
    );
    expect(screen.getByText("Valid")).toBeTruthy();
    expect(screen.getByText("Pass 1 of 2")).toBeTruthy();
    await waitFor(() => expect(container.querySelector("svg")).toBeTruthy());
  });

  it("marks used and cancelled passes distinctly", () => {
    const { rerender } = render(
      <TicketPass
        booking={booking}
        index={1}
        ticket={{ id: "x", status: "checked_in", checkedInAt: new Date().toISOString(), credential: "TKT1.a.b" }}
      />,
    );
    expect(screen.getByText("Checked in")).toBeTruthy();
    expect(screen.getByText(/^Used /)).toBeTruthy();
    rerender(
      <TicketPass booking={booking} index={1} ticket={{ id: "x", status: "cancelled", checkedInAt: null, credential: "TKT1.a.b" }} />,
    );
    expect(screen.getByText("Cancelled")).toBeTruthy();
  });
});
