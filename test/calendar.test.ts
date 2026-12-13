import { describe, expect, it } from "vitest";
import { eventIcs } from "../src/shared/calendar";

const event = {
  id: "e1",
  name: "Jazz, Blues; More",
  venue: "NCPA\nHall 1",
  startsAt: "2026-12-22T14:30:00.000Z",
  description: "Line one\nLine two",
};

describe("eventIcs", () => {
  const ics = eventIcs(event);
  const lines = ics.split("\r\n");

  it("is a well-formed calendar with CRLF line endings", () => {
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines.at(-2)).toBe("END:VCALENDAR");
    expect(lines.at(-1)).toBe("");
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("END:VEVENT");
  });

  it("stores the start in UTC and a stable uid", () => {
    expect(ics).toContain("DTSTART:20261222T143000Z");
    expect(ics).toContain("UID:e1@gatepass");
  });

  it("escapes text values per RFC 5545", () => {
    expect(ics).toContain("SUMMARY:Jazz\\, Blues\; More");
    expect(ics).toContain("LOCATION:NCPA\\nHall 1");
    expect(ics).toContain("DESCRIPTION:Line one\\nLine two");
  });

  it("folds lines longer than 75 octets", () => {
    const long = eventIcs({ ...event, description: "x".repeat(200) });
    for (const line of long.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});
