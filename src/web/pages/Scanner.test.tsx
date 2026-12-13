import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderAt, sampleEvent } from "../test/render";
import { Scanner } from "./Scanner";

afterEach(() => vi.unstubAllGlobals());

const scan = async (response: { status?: number; json: unknown }) => {
  const calls = mockApi({
    "GET /api/check-in/events": () => ({ json: { events: [sampleEvent()] } }),
    "POST /api/check-in": () => response,
  });
  renderAt("/scan", "/scan", <Scanner />);
  await userEvent.type(await screen.findByLabelText("Or enter ticket code"), "TKT1.some.credential");
  await userEvent.click(screen.getByRole("button", { name: "Check in" }));
  return calls;
};
const err = (code: string, message: string, details?: unknown) => ({ status: 409, json: { error: { code, message, details } } });

describe("Scanner outcomes come from the server's verdict", () => {
  it("admits a valid ticket", async () => {
    const calls = await scan({
      json: {
        outcome: "valid",
        ticket: {
          id: "t",
          shortCode: "ABC12345",
          holder: "Asha Rao",
          bookingId: "b",
          event: { id: "e1", name: "Sunset", venue: "v", startsAt: "" },
          checkedInAt: "",
        },
      },
    });
    expect(await screen.findByText("Admit")).toBeTruthy();
    expect(screen.getByText(/Asha Rao/)).toBeTruthy();
    expect(calls.find((c) => c.path === "/api/check-in")?.body).toEqual({ credential: "TKT1.some.credential", eventId: sampleEvent().id });
  });

  it.each([
    ["ALREADY_CHECKED_IN", "Already checked in", err("ALREADY_CHECKED_IN", "used", { checkedInAt: new Date().toISOString() })],
    ["TICKET_CANCELLED", "Ticket cancelled", err("TICKET_CANCELLED", "cancelled")],
    ["WRONG_EVENT", "Wrong event", err("WRONG_EVENT", "This ticket is for X")],
    ["INVALID_TICKET", "Invalid ticket", { status: 404, json: { error: { code: "INVALID_TICKET", message: "not valid" } } }],
    ["FORBIDDEN", "Not authorised to scan", { status: 403, json: { error: { code: "FORBIDDEN", message: "no" } } }],
  ])("shows %s distinctly", async (_code, title, response) => {
    await scan(response);
    expect(await screen.findByText(title)).toBeTruthy();
    expect(screen.queryByText("Admit")).toBeNull();
  });
});
