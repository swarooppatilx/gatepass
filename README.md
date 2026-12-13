# Gatepass: Event Ticket Booking System

Discover events, book tickets, receive individual QR passes, and check attendees in at the gate. Built on Cloudflare end to end (Workers, D1, Static Assets, Turnstile) with Cloudinary for event images.

**Live:** https://gatepass.swarooppatil.com.  See [Delivery status](#delivery-status).

## Features
- **Accounts:** email verification before first sign-in, forgot/reset password (single-use links that expire after an hour, other sessions revoked on reset), an account page with the list of signed-in devices (sign out any or all) and change-password, and confirmation emails for password changes. Failures are worded identically for unknown and known addresses, return URLs must be same-site paths, and passwords need 10–128 characters.
- **Profile picture:** every account gets a generated Sprouts avatar (DiceBear, CC0) from a random per-account seed; it can be changed from the Account page and is shown in the header and in admin attendee lists. It is drawn in the browser, so no avatar service sees any user data.
- **Abuse limits:** Turnstile on sign-up, sign-in, reset and resend; per-account sign-in throttle (10 failures in 15 minutes), reset (3 per hour) and verification-resend (1 per minute, 5 per hour) limits kept in D1; per-user limits on booking, cancelling, scanning, image signatures and admin writes; request bodies capped (16 KB for auth); structured security log lines that never contain passwords, tokens, emails or ticket credentials.
- **Attendees:** register/login, browse upcoming events, search (name, venue, code), filter (category, date range, price range) and sort (date, price), book 1–10 tickets, booking history grouped into upcoming, past and cancelled, cancel before the event starts, one digital pass with QR per seat, add to calendar (.ics), and a confirmation or cancellation email.
- **Admins:** create/edit/delete events, add seats, view bookings, attendees and sales for an event.
- **Gate (staff or admin):** camera or manual ticket entry, server-side verification, atomic one-time check-in with distinct outcomes (valid, already used, cancelled, invalid, wrong event, admission closed).
- Event pages suggest other upcoming events in the same category. Sample events use free-licence Unsplash photos from `public/seed/` (see Image credits); admins can upload real images (Cloudinary).
- **Discoverability:** event URLs are `/events/{name-slug}-{8-hex id prefix}`; renamed events and bare-id links redirect (301) to the current URL. Category (`/categories/…`) and city (`/cities/…`) pages exist only while they have upcoming events. The Worker fills each public page with its own title, description, canonical, Open Graph and Twitter tags, JSON-LD (Event, Organization, WebSite, BreadcrumbList) and readable content in the first HTML response, so crawlers and link previews do not depend on JavaScript. `/sitemap.xml` and `/robots.txt` are generated from the database; finished events stay indexable for 90 days. Account, booking, ticket and admin screens are `noindex`. Share images are JPEG/PNG renditions (crawlers ignore SVG), and there is a web app manifest with icons.
- Sold-out and started events cannot be booked; booking is idempotent; sample events are labelled "Sample".

## Stack
React, Vite, TypeScript, Cloudflare Kumo, Tailwind, React Router, TanStack Query, React Hook Form, Zod · Hono on Cloudflare Workers · D1 + Drizzle ORM · Better Auth (HttpOnly cookie sessions, database rate limiting) · Turnstile · Cloudinary (images) · Resend (email) · Vitest (Workers runtime) · Playwright.

## Architecture
One Worker serves the SPA and `/api/*`. `routes/` (HTTP) → `services/` (rules and SQL) → D1. D1 has no interactive transactions, so booking, cancellation and check-in are single `batch()` calls whose statements are guarded with `changes()`; inventory is decremented by a conditional `UPDATE … WHERE available_seats >= ?`. Ticket credentials are `TKT1.<id>.<HMAC>`; only the SHA-256 is stored, and the owner's QR is re-derived from `TICKET_SECRET`. Roles (`user`, `staff`, `admin`) come from the server session only. The assessment's `POST /api/auth/register` and `/login` are aliases for Better Auth's email/password handlers; sessions are signed cookie tokens rather than JWTs.

Assumptions: events have no end time, so admission stays open until 24 h after the start; events with bookings cannot be deleted; editing an event never changes seat counts (use add-seats).

## Setup
```bash
npm install
cp /dev/null .dev.vars   # then add the three variables below
npm run db:migrate:local
npm run db:seed:local    # optional sample events
npm run dev              # http://localhost:5173
```
`.dev.vars` (ignored by git): `APP_URL=http://localhost:5173`, `BETTER_AUTH_SECRET`, `TICKET_SECRET`, `TURNSTILE_SECRET_KEY` (Cloudflare's test secret `1x0000000000000000000000000000000AA` works locally), `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `RESEND_API_KEY` (optional: without it no email is sent); copy `.dev.vars.example`. Also set `CLOUDINARY_CLOUD_NAME` in `wrangler.jsonc`. Without them image upload is hidden. Turnstile is enforced only when `TURNSTILE_SITE_KEY` is set (it is public, set in `wrangler.jsonc`).

Make an admin or staff user by registering, then run `npm run admin:promote -- you@example.com admin` (add `--remote` for production). Roles cannot be granted through the API.

Migrations are generated by Drizzle into `migrations/` and applied with Wrangler (`db:migrate:local`, `db:migrate:remote`).

## Tests
`npm test` (Vitest inside the Workers runtime: auth, events, booking, idempotency, concurrency, check-in, authorization) · `npm run typecheck` · `npm run lint` · `npm run format:check` · `npm run test:e2e` (Playwright journeys).

### Test report (13 Dec 2026, local run on `main`)
| Suite | Result |
| --- | --- |
| `test/auth.test.ts`: register/login, cookie flags, role escalation, CSRF, Turnstile | 7 / 7 |
| `test/account.test.ts`: verification (single-use, expiry), reset flow, session revocation, change-password, enumeration, throttles, body size, security log | 20 / 20 |
| `test/avatar.test.ts`: random seeds, own-avatar-only updates, validation, no client-chosen seeds, admin view | 12 / 12 |
| `test/redirect.test.ts`: return-URL validation (pure unit tests) | 15 / 15 |
| `test/events.test.ts`: CRUD, add-seats, search, filters, sorting, pagination, timestamps | 20 / 20 |
| `test/bookings.test.ts`: booking, idempotency, rollback, concurrent bookings and cancels, ownership | 28 / 28 |
| `test/checkin.test.ts`: tickets, verify, check-in, concurrent scans, admin views | 15 / 15 |
| `test/images.test.ts`: Cloudinary signing, asset verification, cleanup, outage | 11 / 11 |
| `test/email.test.ts`: confirmation and cancellation emails, retries, Resend failure, no key | 7 / 7 |
| `test/calendar.test.ts`: iCalendar generation and escaping (pure unit tests) | 4 / 4 |
| `test/seo.test.ts`: slugs, canonical URLs, titles and descriptions, share images, indexing rules, JSON-LD (pure unit tests) | 27 / 27 |
| `test/discovery.test.ts`: slug lookups, short-id uniqueness in the database, cities, discovery counts | 6 / 6 |
| `test/pages.test.ts`: server-rendered tags, redirects, 404s, crawler user agents, escaping, sitemap, robots, private routes | 23 / 23 |
| **Worker-runtime tests (Vitest)** | **195 / 195 passed** |
| `src/web/**/*.test.tsx`: booking quantity and states, discovery, cancellation, auth and recovery forms, account page, tickets, scanner outcomes (Vitest + Testing Library, jsdom) | **60 / 60 passed** |
| Playwright E2E (`e2e/journey.spec.ts`, `e2e/seo.spec.ts`) | **6 / 6 passed** |

`npm run lint`, `npm run format:check`, `npm run typecheck` and `npm run build` are clean. Backend rules are exercised through the real Worker and D1 (there is no separate mocked unit layer). On GitHub Actions the `check` and `e2e` jobs passed on the last pushed commit; the `deploy` job fails until the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets are added. Screenshots are generated by the E2E run into `docs/screenshots/`.

![Production home](docs/screenshots/production-home.png)
![Production home on a phone](docs/screenshots/production-home-mobile.png)
![Production event page](docs/screenshots/production-event.png)
![Production sign-up](docs/screenshots/production-register.png)
![Digital tickets](docs/screenshots/digital-tickets.png)
![Check-in](docs/screenshots/check-in-duplicate.png)

## Image credits

Profile avatars use the “Sprouts” style by DiceBear (CC0 1.0; no attribution required, credited here anyway).

Sample-event photos are from [Unsplash](https://unsplash.com) and used under the [Unsplash License](https://unsplash.com/license): [concert](https://unsplash.com/photos/stage-light-front-of-audience-NYrVisodQ2M), [jazz](https://unsplash.com/photos/person-playing-trumpet-during-night-time-A10y2Eq7OHY), [sports](https://unsplash.com/photos/cricket-batsman-hitting-ball-on-field-dE3exzmYlKc), [comedy](https://unsplash.com/photos/laugh-neon-signage-imlD5dbcLM4), [workshop](https://unsplash.com/photos/pottery-wheel-with-clay-and-tools-ZSgWcW70cTs), [theatre](https://unsplash.com/photos/silhouette-of-three-performers-on-stage-p6rNTdAPbuk), [conference](https://unsplash.com/photos/man-speaking-in-front-of-crowd-RfiBK6Y_upQ), [festival](https://unsplash.com/photos/string-lights-during-night-time-Bwg5L-sks3g), [run](https://unsplash.com/photos/people-running-on-gray-asphalt-road-during-daytime-Y0woUmyxGrw), [summit](https://unsplash.com/photos/speaker-on-stage-addressing-large-audience-6vAjp0pscX0).

## Deployment
Config is in `wrangler.jsonc` (D1 database `tickets`, custom domain `gatepass.swarooppatil.com`). Set secrets with `npx wrangler secret put <NAME>` for `BETTER_AUTH_SECRET`, `TICKET_SECRET`, `TURNSTILE_SECRET_KEY`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `RESEND_API_KEY` (optional: without it no email is sent); apply migrations with `npm run db:migrate:remote`; then `npm run deploy`. Images are uploaded browser-to-Cloudinary using parameters the Worker signs; the Worker then accepts only URLs in this event's folder of the configured cloud. Until Cloudinary is configured, events show generated date posters.

## CI/CD
`.github/workflows/ci.yml` runs on pull requests and pushes to `main`: format check and lint (Biome), typecheck, Vitest in the Workers runtime, production build, and a Playwright job. A push to `main` deploys only after those pass: it applies remote D1 migrations, runs `wrangler deploy`, then smoke-tests the live site. Required GitHub Actions secrets: `CLOUDFLARE_API_TOKEN` (Workers and D1 edit permissions) and `CLOUDFLARE_ACCOUNT_ID`. 

## Delivery status
Production is deployed at the URL above (core pages and the Turnstile gate checked by hand; a full signup on production is still unverified). Not yet done: a signed-in production signup check and the public repository or git bundle. Deadline: 10:00 PM IST, 13 Dec 2026.

## My AI Usage
**Tool:** Claude Code (model: Claude Sonnet 5.5), driven from a terminal in this repository.

**How it was used:** Claude Code did the hands-on work in this project: it read the specification and the Kumo, Better Auth and Cloudflare documentation, chose the architecture within the mandated stack, wrote the schema, API, React app, tests, CI workflow and docs, ran the test suites and builds, and deployed to Cloudflare. I directed it with the specification and follow-up instructions (for example switching image storage from R2 to Cloudinary, and supplying the Cloudinary and Cloudflare account access it needed).

**Workflow impact:** backend rules (events, booking, check-in, images) were written as failing tests first and committed as `test:` commits before the matching `feat:` commit; some commits bundle tests with implementation, and the first scaffold commit includes tests that were red at that point. The git history is the record. Concurrency and rollback behaviour is asserted by running requests in parallel against D1 in the Workers runtime.

**Limitations and mistakes caught during verification:** it first used a deprecated Workers test package and a Vite plugin major version that no longer reads `wrangler.jsonc` (both found when installing and building); it assumed R2 was available on the account (it was not); its first Cloudinary design trusted a client-supplied URL, which was replaced by server-side asset verification when checked against the specification; several E2E failures came from rate limiting and Turnstile configuration rather than product bugs, and one CI-only failure came from a test selector that matched two links once the home page featured the next event; and when asked for event photos it could not verify the licence of any stock photo it found, so the sample events use artwork it drew itself instead. Commits before the formatting change used one blank line, not two, before the co-author trailer.

The conversation export for this project is in `prompts/` (Claude Code's own session file, in its original JSONL format).
