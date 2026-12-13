import { expect, test } from "@playwright/test";
import { createEventViaUi, promote, registerViaApi, signIn, uid, visitorContext } from "./helpers";

test("event pages carry their metadata and content before JavaScript runs, and still hydrate", async ({ browser }) => {
  const tag = uid();
  const name = `SEO Night ${tag}`;
  const admin = await visitorContext(browser);
  const page = await admin.newPage();
  const email = `seo-${tag}@example.com`;
  await registerViaApi(admin.request, "SEO Admin", email);
  promote(email, "admin");
  await signIn(page, email);
  const eventId = await createEventViaUi(page, { code: `SEO-${tag.toUpperCase()}`, name, seats: 5, price: 299 });

  // A crawler-like visit: no JavaScript, old-style id URL. It lands on the canonical slug URL with real content.
  const bot = await browser.newContext({ javaScriptEnabled: false });
  const botPage = await bot.newPage();
  const res = await botPage.goto(`/events/${eventId}`);
  expect(res?.status()).toBe(200);
  expect(botPage.url()).toMatch(new RegExp(`/events/seo-night-${tag}-[0-9a-f]{8}$`));
  await expect(botPage.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(botPage).toHaveTitle(new RegExp(`^${name} \\| Tickets`));
  await expect(botPage.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/events\/seo-night-/);
  await expect(botPage.locator('meta[property="og:image"]')).toHaveAttribute("content", /og\.(jpg|png)|res\.cloudinary\.com/);
  expect(await botPage.locator('script[type="application/ld+json"]').count()).toBeGreaterThan(0);
  await bot.close();

  // A normal visit hydrates the same URL into the interactive page.
  const user = await visitorContext(browser);
  const userPage = await user.newPage();
  await userPage.goto(`/events/${eventId}`);
  await expect(userPage.getByRole("button", { name: /Book 1 ticket|Sign in to book/ })).toBeVisible();
  await expect(userPage).toHaveURL(/\/events\/seo-night-/);
});

test("private screens are noindex and crawler files are served", async ({ request }) => {
  for (const path of ["/login", "/bookings", "/admin"]) {
    const res = await request.get(path);
    expect(res.headers()["x-robots-tag"], path).toBe("noindex, nofollow");
  }
  const robots = await request.get("/robots.txt");
  expect(await robots.text()).toContain("Sitemap:");
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.headers()["content-type"]).toContain("xml");
  expect((await request.get("/manifest.webmanifest")).ok()).toBe(true);
  expect((await request.get("/events/does-not-exist-00000000")).status()).toBe(404);
});
