import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderAt } from "../test/render";
import { Login, Register } from "./AuthPages";
import { ForgotPassword, ResetPassword } from "./RecoveryPages";

afterEach(() => vi.unstubAllGlobals());
const config = { "GET /api/config": () => ({ json: { turnstileSiteKey: "", imagesEnabled: false } }) };
const password = (label = "Password") => screen.getByLabelText(label, { exact: true });

describe("when already signed in", () => {
  it("leaves the sign-in and sign-up screens instead of showing the form again", async () => {
    const me = { id: "u1", name: "Asha Rao", email: "asha@example.com", emailVerified: true, role: "user", avatarSeed: "abcdefgh" };
    mockApi({ ...config, "GET /api/me": () => ({ json: { user: me } }) });
    renderAt("/login", "/login", <Login />);
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Welcome back" })).toBeNull());
  });
});

describe("sign up", () => {
  it("asks for an email and a password only; the name comes later", () => {
    mockApi(config);
    renderAt("/register", "/register", <Register />);
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByLabelText("Email")).toBeTruthy();
    expect(password()).toBeTruthy();
  });

  it("validates input before calling the API, and states the 10-character rule", async () => {
    const calls = mockApi(config);
    renderAt("/register", "/register", <Register />);
    await userEvent.type(screen.getByLabelText("Email"), "not-an-email");
    await userEvent.type(password(), "short");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Enter a valid email address")).toBeTruthy();
    expect(screen.getByText("Use at least 10 characters")).toBeTruthy();
    expect(calls.some((c) => c.path === "/api/auth/register")).toBe(false);
  });

  it("asks the user to verify their email instead of signing them in", async () => {
    const calls = mockApi({ ...config, "POST /api/auth/register": () => ({ json: { token: null, user: { id: "u" } } }) });
    renderAt("/register", "/register", <Register />);
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.type(password(), "correct-horse-battery");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeTruthy();
    expect(screen.getByText(/asha@example.com/)).toBeTruthy();
    expect(screen.queryByTestId("navigated")).toBeNull();
    expect(calls.find((c) => c.path === "/api/auth/register")?.body).toEqual({
      name: "Asha",
      email: "asha@example.com",
      password: "correct-horse-battery",
      callbackURL: "/email-verified",
    });
    // Right after sign-up the server's cooldown is running, so resending is offered but not yet allowed.
    expect((screen.getByRole("button", { name: "Resend email" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("goes straight in when the server started a session (verification not required)", async () => {
    mockApi({
      ...config,
      "POST /api/auth/register": () => ({ json: { token: "t", user: { id: "u" } } }),
      "GET /api/me": () => ({ json: { user: null } }),
    });
    renderAt("/register", "/register", <Register />);
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.type(password(), "correct-horse-battery");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(screen.getByTestId("navigated")).toBeTruthy());
  });

  it("shows a generic message when sign-up fails, without saying why", async () => {
    mockApi({ ...config, "POST /api/auth/register": () => ({ status: 400, json: { code: "INVALID", message: "internal detail" } }) });
    renderAt("/register", "/register", <Register />);
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.type(password(), "correct-horse-battery");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Check your details and try again.")).toBeTruthy();
    expect(screen.queryByText(/internal detail/)).toBeNull();
  });
});

describe("sign in", () => {
  it("uses one message for a wrong password and an unknown account", async () => {
    mockApi({
      ...config,
      "POST /api/auth/login": () => ({ status: 401, json: { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" } }),
    });
    renderAt("/login", "/login", <Login />);
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.type(password(), "wrong-password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Incorrect email or password.")).toBeTruthy();
    expect(screen.queryByTestId("navigated")).toBeNull();
  });

  it("sends an unverified account to the verification step", async () => {
    mockApi({
      ...config,
      "POST /api/auth/login": () => ({ status: 403, json: { code: "EMAIL_NOT_VERIFIED", message: "Email not verified" } }),
    });
    renderAt("/login", "/login", <Login />);
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.type(password(), "correct-horse-battery");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeTruthy();
  });

  it("explains a rate limit and keeps the user on the form", async () => {
    mockApi({ ...config, "POST /api/auth/login": () => ({ status: 429, json: { code: "RATE_LIMITED", message: "slow down" } }) });
    renderAt("/login", "/login", <Login />);
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.type(password(), "whatever-password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText(/Too many attempts/)).toBeTruthy();
  });

  it("lets the user hide the typed password, and links to recovery", async () => {
    mockApi(config);
    renderAt("/login", "/login", <Login />);
    await userEvent.type(password(), "correct-horse-battery");
    // Kumo's SensitiveInput shows what you type while the field is focused; its toggle hides the value again.
    expect((password() as HTMLInputElement).type).toBe("text");
    await userEvent.click(screen.getByRole("button", { name: "Hide value" }));
    expect((password() as HTMLInputElement).type).toBe("password");
    expect(screen.getByRole("link", { name: "Forgot your password?" }).getAttribute("href")).toBe("/forgot-password");
  });

  it("ignores an off-site return address and lands on the home route", async () => {
    mockApi({
      ...config,
      "POST /api/auth/login": () => ({ json: { user: { id: "u" } } }),
      "GET /api/me": () => ({ json: { user: null } }),
    });
    renderAt("/login?next=//evil.example", "/login", <Login />);
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.type(password(), "correct-horse-battery");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(screen.getByTestId("navigated")).toBeTruthy());
  });
});

describe("password recovery", () => {
  it("answers the same way whatever the address, and says nothing about accounts", async () => {
    const calls = mockApi({ ...config, "POST /api/auth/request-password-reset": () => ({ json: { status: true } }) });
    renderAt("/forgot-password", "/forgot-password", <ForgotPassword />);
    await userEvent.type(screen.getByLabelText("Email"), "nobody@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByText(/If an account exists for nobody@example.com/)).toBeTruthy();
    expect(calls.find((c) => c.path === "/api/auth/request-password-reset")?.body).toEqual({
      email: "nobody@example.com",
      redirectTo: "/reset-password",
    });
  });

  it("requires matching new passwords before calling the API", async () => {
    const calls = mockApi(config);
    renderAt("/reset-password?token=abc", "/reset-password", <ResetPassword />);
    await userEvent.type(password("New password"), "a-brand-new-password");
    await userEvent.type(password("Confirm new password"), "a-different-password");
    await userEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText("The passwords don't match")).toBeTruthy();
    expect(calls.some((c) => c.path === "/api/auth/reset-password")).toBe(false);
  });

  it("submits the emailed token with the new password and returns to sign-in", async () => {
    const calls = mockApi({ ...config, "POST /api/auth/reset-password": () => ({ json: { status: true } }) });
    renderAt("/reset-password?token=abc", "/reset-password", <ResetPassword />);
    await userEvent.type(password("New password"), "a-brand-new-password");
    await userEvent.type(password("Confirm new password"), "a-brand-new-password");
    await userEvent.click(screen.getByRole("button", { name: "Change password" }));
    await waitFor(() => expect(screen.getByTestId("navigated")).toBeTruthy());
    expect(calls.find((c) => c.path === "/api/auth/reset-password")?.body).toEqual({ token: "abc", newPassword: "a-brand-new-password" });
  });

  it("offers a fresh link when the token is missing or already refused", async () => {
    mockApi(config);
    renderAt("/reset-password?error=INVALID_TOKEN", "/reset-password", <ResetPassword />);
    expect(await screen.findByRole("heading", { name: "This link has expired" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Request a new link" }).getAttribute("href")).toBe("/forgot-password");
  });
});
