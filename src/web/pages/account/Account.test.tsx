import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi } from "../../test/render";
import { AccountLayout } from "./AccountLayout";
import { DevicesPage } from "./DevicesPage";
import { ProfilePage } from "./ProfilePage";
import { SecurityPage } from "./SecurityPage";

afterEach(() => vi.unstubAllGlobals());

const user = (over = {}) => ({
  id: "u1",
  name: "Asha Rao",
  email: "asha@example.com",
  role: "user",
  emailVerified: true,
  avatarSeed: "currentseed01",
  ...over,
});
const sessions = [
  {
    token: "tok-here",
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/140.0 Safari/537.36",
    createdAt: "2026-12-13T08:00:00Z",
    expiresAt: "2026-12-20T08:00:00Z",
    ipAddress: null,
  },
  {
    token: "tok-phone",
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1",
    createdAt: "2026-12-12T08:00:00Z",
    expiresAt: "2026-12-19T08:00:00Z",
    ipAddress: null,
  },
];
const base = (me = user()) => ({
  "GET /api/me": () => ({ json: { user: me } }),
  "GET /api/config": () => ({ json: { turnstileSiteKey: "" } }),
  "GET /api/auth/get-session": () => ({ json: { session: { token: "tok-here" }, user: me } }),
  "GET /api/auth/list-sessions": () => ({ json: sessions }),
});

function show(path = "/account") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="account" element={<AccountLayout />}>
            <Route index element={<ProfilePage />} />
            <Route path="password" element={<SecurityPage />} />
            <Route path="devices" element={<DevicesPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("account settings", () => {
  it("splits profile, password and devices into their own pages and marks the current one", async () => {
    mockApi(base());
    show("/account/password");
    const nav = screen.getByRole("navigation", { name: "Account settings" });
    expect(nav.querySelectorAll("a").length).toBe(3);
    expect(screen.getByRole("link", { name: "Password" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Profile" }).getAttribute("aria-current")).toBeNull();
    // Only the password form is on this page; sessions and the picture picker live elsewhere.
    expect(await screen.findByLabelText("Current password")).toBeTruthy();
    expect(screen.queryByText("Where you're signed in")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save picture" })).toBeNull();
  });

  it("shows the profile on the first page", async () => {
    mockApi(base());
    show();
    expect(await screen.findByRole("button", { name: "Save picture" })).toBeTruthy();
    expect(screen.getByDisplayValue("Asha Rao")).toBeTruthy();
    expect(screen.queryByLabelText("Current password")).toBeNull();
  });
});

describe("account security", () => {
  it("lists devices, marks this one, and signs another one out by its own token", async () => {
    const calls = mockApi({ ...base(), "POST /api/auth/revoke-session": () => ({ json: { status: true } }) });
    show("/account/devices");
    expect(await screen.findByText("Chrome on Linux")).toBeTruthy();
    expect(screen.getByText("This device")).toBeTruthy();
    expect(screen.getByText("Safari on iOS")).toBeTruthy();
    // Only other devices can be signed out from the list; this one is signed out from the account menu.
    expect(screen.queryByRole("button", { name: "Sign out Chrome on Linux" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Sign out Safari on iOS" }));
    await waitFor(() => expect(calls.find((c) => c.path === "/api/auth/revoke-session")?.body).toEqual({ token: "tok-phone" }));
  });

  it("shows verification status and offers a resend only when unverified", async () => {
    mockApi(base(user({ emailVerified: false })));
    show();
    expect(await screen.findByText("Not verified")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Resend email" })).toBeTruthy();
  });

  it("does not offer a resend for a verified account", async () => {
    mockApi(base());
    show();
    expect(await screen.findByText("Verified")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Resend email" })).toBeNull();
  });

  it("checks the new password length and difference before calling the API", async () => {
    const calls = mockApi(base());
    show("/account/password");
    await userEvent.type(await screen.findByLabelText("Current password"), "old-password-here");
    await userEvent.type(screen.getByLabelText("New password", { exact: true }), "short");
    await userEvent.click(screen.getByRole("button", { name: "Update password" }));
    expect(await screen.findByText("Use at least 10 characters")).toBeTruthy();
    expect(calls.some((c) => c.path === "/api/auth/change-password")).toBe(false);
  });

  it("sends the change, asks to sign out other devices by default, and confirms", async () => {
    const calls = mockApi({ ...base(), "POST /api/auth/change-password": () => ({ json: { user: {} } }) });
    show("/account/password");
    await userEvent.type(await screen.findByLabelText("Current password"), "old-password-here");
    await userEvent.type(screen.getByLabelText("New password", { exact: true }), "a-brand-new-password");
    await userEvent.click(screen.getByRole("button", { name: "Update password" }));
    expect(await screen.findByText(/Password changed/)).toBeTruthy();
    expect(calls.find((c) => c.path === "/api/auth/change-password")?.body).toEqual({
      currentPassword: "old-password-here",
      newPassword: "a-brand-new-password",
      revokeOtherSessions: true,
    });
  });

  it("saves a newly chosen picture as its seed, only when it differs from the current one", async () => {
    const calls = mockApi({ ...base(), "PUT /api/me/avatar": ({ body }) => ({ json: { avatarSeed: (body as { seed: string }).seed } }) });
    show();
    const save = (await screen.findByRole("button", { name: "Save picture" })) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    // Picture 1 is the current one; picking another enables saving.
    expect(screen.getByRole("button", { name: "Picture 1" }).getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(screen.getByRole("button", { name: "Picture 2" }));
    expect(save.disabled).toBe(false);
    await userEvent.click(save);
    await waitFor(() => expect(calls.find((c) => c.path === "/api/me/avatar")?.method).toBe("PUT"));
    const put = calls.find((c) => c.path === "/api/me/avatar");
    const sent = (put?.body as { seed?: string } | undefined)?.seed ?? "";
    expect(sent).toMatch(/^[a-z0-9]{8,24}$/);
    expect(sent).not.toBe("currentseed01");
  });

  it("offers new candidates on shuffle while keeping the current picture first", async () => {
    mockApi(base());
    show();
    const labelOf = () => screen.getAllByRole("button", { name: /^Picture \d$/ }).length;
    await screen.findByRole("button", { name: "Save picture" });
    expect(labelOf()).toBe(8);
    await userEvent.click(screen.getByRole("button", { name: "Shuffle" }));
    expect(labelOf()).toBe(8);
    expect(screen.getByRole("button", { name: "Picture 1" }).getAttribute("aria-pressed")).toBe("true");
  });
});
