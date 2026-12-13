import { type BrowserContext, type Page, expect, test } from "@playwright/test";
import { createEventViaUi, promote, registerViaApi, signIn, signUpViaUi, uid, visitorContext } from "./helpers";

const shot = (page: Page, name: string) => page.screenshot({ path: `docs/screenshots/${name}.png` });

async function newSession(browser: import("@playwright/test").Browser): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await visitorContext(browser);
  return { ctx, page: await ctx.newPage() };
}

test("register → discover → book → digital ticket → verify → check in", async ({ browser }) => {
  const tag = uid();
  const eventName = `E2E Jazz ${tag}`;

  // Admin sets up an event.
  const admin = await newSession(browser);
  const adminEmail = `admin-${tag}@example.com`;
  await registerViaApi(admin.ctx.request, "Event Admin", adminEmail);
  promote(adminEmail, "admin");
  await signIn(admin.page, adminEmail);
  const eventId = await createEventViaUi(admin.page, { code: `E2E-${tag.toUpperCase()}`, name: eventName, seats: 5, price: 499 });

  // Attendee registers, finds the event with search, and books two tickets.
  const user = await newSession(browser);
  await signUpViaUi(user.page, "Asha Attendee", `asha-${tag}@example.com`);
  await user.page.goto("/");
  await user.page.getByLabel("Search events").fill(eventName);
  // When this is the only event it is both the featured "Next up" link and a list card, so take the first.
  await user.page
    .getByRole("link", { name: new RegExp(eventName) })
    .first()
    .click();
  await expect(user.page.getByRole("heading", { name: eventName })).toBeVisible();
  await user.page.getByRole("button", { name: "More tickets" }).click();
  await expect(user.page.getByText("₹998")).toBeVisible();
  await shot(user.page, "event-detail");
  await user.page.getByRole("button", { name: "Book 2 tickets" }).click();

  // Digital tickets: one pass (own QR) per seat.
  await expect(user.page.getByText("You're booked!")).toBeVisible();
  await expect(user.page.locator("article")).toHaveCount(2);
  await expect(user.page.getByRole("img", { name: "Ticket QR code" })).toHaveCount(2);
  await shot(user.page, "digital-tickets");
  const bookingId = user.page.url().split("/").pop();
  const { booking } = await (await user.ctx.request.get(`/api/bookings/${bookingId}`)).json();
  const credential: string = booking.tickets[0].credential;

  // Gate: admin opens the scanner, enters the credential, ticket is admitted once.
  await admin.page.goto(`/scan?event=${eventId}`);
  await admin.page.getByLabel("Or enter ticket code").fill(credential);
  await admin.page.getByRole("button", { name: "Check in" }).click();
  await expect(admin.page.getByText("Admit", { exact: true })).toBeVisible();
  await shot(admin.page, "check-in-admit");
  await admin.page.getByLabel("Or enter ticket code").fill(credential);
  await admin.page.getByRole("button", { name: "Check in" }).click();
  await expect(admin.page.getByText("Already checked in")).toBeVisible();
  await shot(admin.page, "check-in-duplicate");

  // The attendee's pass now shows as used, and admin overview reflects it.
  await user.page.reload();
  await expect(user.page.getByText("Checked in")).toBeVisible();
  await admin.page.goto(`/admin/events/${eventId}`);
  await expect(admin.page.getByText("1 / 2")).toBeVisible();
  await shot(admin.page, "admin-event");
});

test("booking can be cancelled and the seats come back", async ({ browser }) => {
  const tag = uid();
  const admin = await newSession(browser);
  const adminEmail = `admin-${tag}@example.com`;
  await registerViaApi(admin.ctx.request, "Event Admin", adminEmail);
  promote(adminEmail, "admin");
  await signIn(admin.page, adminEmail);
  const eventId = await createEventViaUi(admin.page, { code: `CXL-${tag.toUpperCase()}`, name: `E2E Cancel ${tag}`, seats: 3, price: 100 });

  const user = await newSession(browser);
  await signUpViaUi(user.page, "Cancel Carl", `carl-${tag}@example.com`);
  await user.page.goto(`/events/${eventId}`);
  await user.page.getByRole("button", { name: "More tickets" }).click();
  await user.page.getByRole("button", { name: "Book 2 tickets" }).click();
  await expect(user.page.getByText("You're booked!")).toBeVisible();

  await user.page.goto("/bookings");
  await shot(user.page, "my-bookings");
  await user.page.getByRole("button", { name: "Cancel booking" }).click();
  await user.page.getByRole("button", { name: "Yes, cancel" }).click();
  await expect(user.page.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(user.page.getByRole("button", { name: "Cancel booking" })).toHaveCount(0);

  const { event } = await (await user.ctx.request.get(`/api/events/${eventId}`)).json();
  expect(event.availableSeats).toBe(3);
});

test("a regular user cannot reach admin or scanner pages or APIs", async ({ browser }) => {
  const tag = uid();
  const user = await newSession(browser);
  await signUpViaUi(user.page, "Plain User", `plain-${tag}@example.com`);
  await user.page.goto("/admin");
  await expect(user.page.getByText("You don't have access to this page.")).toBeVisible();
  expect((await user.ctx.request.get("/api/admin/events")).status()).toBe(403);
  expect(
    (
      await user.ctx.request.post("/api/check-in", {
        data: { credential: "x".repeat(20), eventId: "e" },
        headers: { origin: "http://localhost:5173" },
      })
    ).status(),
  ).toBe(403);
});

test("home page lists seeded events and filters by category (mobile)", async ({ browser }) => {
  const ctx = await visitorContext(browser, { viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Find your next night out." })).toBeVisible();
  await page.getByRole("tab", { name: "Sports" }).click();
  await expect(page).toHaveURL(/category=sports/);
  await shot(page, "home-mobile");
});
