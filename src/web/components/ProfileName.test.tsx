import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderAt } from "../test/render";
import { NamePrompt } from "./ProfileName";

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("NamePrompt", () => {
  it("asks for a name while it is still the placeholder taken from the email", async () => {
    const calls = mockApi({ "PUT /api/me/profile": () => ({ json: { name: "Asha Rao" } }) });
    renderAt("/", "/", <NamePrompt user={{ name: "Asha", email: "asha@example.com" }} />);
    await userEvent.type(screen.getByLabelText("Your name"), "Asha Rao");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.find((c) => c.path === "/api/me/profile")?.body).toEqual({ name: "Asha Rao" }));
  });

  it("stays away once the person has chosen a name", () => {
    mockApi({});
    renderAt("/", "/", <NamePrompt user={{ name: "Asha Rao", email: "asha@example.com" }} />);
    expect(screen.queryByText("What should we call you?")).toBeNull();
  });

  it("validates before calling the API", async () => {
    const calls = mockApi({});
    renderAt("/", "/", <NamePrompt user={{ name: "Asha", email: "asha@example.com" }} />);
    await userEvent.type(screen.getByLabelText("Your name"), "A");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Use at least 2 characters")).toBeTruthy();
    expect(calls.some((c) => c.path === "/api/me/profile")).toBe(false);
  });

  it("'Not now' hides it for the rest of the session", async () => {
    mockApi({});
    renderAt("/", "/", <NamePrompt user={{ name: "Asha", email: "asha@example.com" }} />);
    await userEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.queryByText("What should we call you?")).toBeNull();
    expect(sessionStorage.getItem("gatepass:name-prompt-dismissed")).toBe("1");
  });
});
