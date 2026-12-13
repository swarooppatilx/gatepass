import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sampleEvent } from "../test/render";
import { AddToCalendar } from "./AddToCalendar";

afterEach(() => vi.restoreAllMocks());

describe("AddToCalendar", () => {
  it("downloads an .ics file for the event", async () => {
    let blob: Blob | undefined;
    URL.createObjectURL = vi.fn((b: Blob) => {
      blob = b;
      return "blob:test";
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<AddToCalendar event={sampleEvent({ name: "Sunset Sessions" })} />);
    await userEvent.click(screen.getByRole("button", { name: "Add to calendar" }));
    expect(click).toHaveBeenCalledOnce();
    expect(blob?.type).toBe("text/calendar");
    expect(await blob?.text()).toContain("SUMMARY:Sunset Sessions");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
  });
});
