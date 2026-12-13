import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderAt } from "../test/render";
import { AccountMenu } from "./AccountMenu";

afterEach(() => vi.unstubAllGlobals());
const user = { name: "Asha Rao", email: "asha@example.com", avatarSeed: "abcdefgh1234" };

describe("AccountMenu", () => {
  it("keeps Sign out behind the avatar instead of in the header", async () => {
    renderAt("/", "/", <AccountMenu user={user} onSignOut={() => {}} />);
    expect(screen.queryByRole("menuitem", { name: "Sign out" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    expect(await screen.findByRole("menuitem", { name: "Sign out" })).toBeTruthy();
    expect(screen.getByText("asha@example.com")).toBeTruthy();
  });

  it("signs out from the menu", async () => {
    const onSignOut = vi.fn();
    renderAt("/", "/", <AccountMenu user={user} onSignOut={onSignOut} />);
    await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));
    await waitFor(() => expect(onSignOut).toHaveBeenCalledOnce());
  });

  it("opens the account settings page", async () => {
    renderAt("/", "/", <AccountMenu user={user} onSignOut={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Account settings" }));
    expect(await screen.findByTestId("navigated")).toBeTruthy();
  });
});
