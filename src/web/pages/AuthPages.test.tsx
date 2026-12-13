import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderAt } from "../test/render";
import { Login, Register } from "./AuthPages";

afterEach(() => vi.unstubAllGlobals());
const config = { "GET /api/config": () => ({ json: { turnstileSiteKey: "", imagesEnabled: false } }) };

describe("auth forms", () => {
  it("validates registration input before calling the API", async () => {
    const calls = mockApi(config);
    renderAt("/register", "/register", <Register />);
    await userEvent.type(screen.getByLabelText("Name"), "Asha");
    await userEvent.type(screen.getByLabelText("Email"), "not-an-email");
    await userEvent.type(screen.getByLabelText("Password", { exact: true }), "short");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Enter a valid email")).toBeTruthy();
    expect(screen.getByText("Use at least 8 characters")).toBeTruthy();
    expect(calls.some((c) => c.path === "/api/auth/register")).toBe(false);
  });

  it("registers with the entered details and moves on", async () => {
    const calls = mockApi({ ...config, "POST /api/auth/register": () => ({ json: { user: { id: "u" } } }) });
    renderAt("/register", "/register", <Register />);
    await userEvent.type(screen.getByLabelText("Name"), "Asha Rao");
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.type(screen.getByLabelText("Password", { exact: true }), "correct-horse-battery");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(screen.getByTestId("navigated")).toBeTruthy());
    expect(calls.find((c) => c.path === "/api/auth/register")?.body).toEqual({
      name: "Asha Rao",
      email: "asha@example.com",
      password: "correct-horse-battery",
    });
  });

  it("shows the server's message for bad credentials and stays on the page", async () => {
    mockApi({
      ...config,
      "POST /api/auth/login": () => ({ status: 401, json: { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" } }),
    });
    renderAt("/login", "/login", <Login />);
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.type(screen.getByLabelText("Password", { exact: true }), "wrong-password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Invalid email or password")).toBeTruthy();
    expect(screen.queryByTestId("navigated")).toBeNull();
  });
});
