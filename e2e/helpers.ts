import { execFileSync } from "node:child_process";
import { type APIRequestContext, type Browser, type BrowserContextOptions, type Page, expect } from "@playwright/test";

export const PASSWORD = "correct-horse-battery";
export const uid = () => Math.random().toString(36).slice(2, 8);

/** Roles are only grantable server-side, so the test promotes via the local D1, as an operator would. */
export function promote(email: string, role: "admin" | "staff") {
  execFileSync(
    "npx",
    ["wrangler", "d1", "execute", "tickets", "--local", "--command", `UPDATE user SET role='${role}' WHERE email='${email}'`],
    { stdio: "pipe" },
  );
}

export async function registerViaApi(request: APIRequestContext, name: string, email: string) {
  const res = await request.post("/api/auth/register", {
    data: { name, email, password: PASSWORD },
    headers: { origin: "http://localhost:5173" },
  });
  expect(res.ok()).toBeTruthy();
}

export async function signIn(page: Page, email: string) {
  // Registering through the API leaves a session behind, and the app sends signed-in visitors away from /login.
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible();
}

export async function signUpViaUi(page: Page, email: string) {
  await page.goto("/register");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible();
}

export async function createEventViaUi(page: Page, o: { code: string; name: string; seats: number; price: number }) {
  await page.goto("/admin/events/new");
  await page.getByLabel("Event code").fill(o.code);
  await page.getByLabel("Name").fill(o.name);
  await page.getByLabel("Venue").fill("E2E Arena, Bengaluru");
  await page.getByLabel("Starts").fill("2027-06-01T19:00");
  await page.getByLabel("Ticket price (₹)").fill(String(o.price));
  await page.getByLabel("Total seats").fill(String(o.seats));
  await page.getByLabel("Description").fill("Created by the end-to-end suite.");
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByRole("heading", { name: o.name })).toBeVisible();
  return page.url().split("/").pop() as string;
}

const octet = () => Math.floor(Math.random() * 254) + 1;

/** Each simulated visitor gets its own client IP, so Better Auth's per-IP rate limit sees distinct users. */
export const visitorContext = (browser: Browser, options: BrowserContextOptions = {}) =>
  browser.newContext({
    baseURL: "http://localhost:5173",
    ...options,
    extraHTTPHeaders: { "cf-connecting-ip": `10.${octet()}.${octet()}.${octet()}` },
  });
