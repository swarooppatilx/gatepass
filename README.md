# Gatepass

[![CI](https://github.com/swarooppatilx/gatepass/actions/workflows/ci.yml/badge.svg)](https://github.com/swarooppatilx/gatepass/actions/workflows/ci.yml)

Event ticketing from discovery to the gate. Find an event, book seats, get an individual QR pass for every ticket, and check attendees in with a phone. The whole product runs on Cloudflare's free plan.

Try it live: <https://gatepass.swarooppatil.com>

![Gatepass home page](docs/screenshots/home.webp)

## What it does

**DISCOVER → EXPLORE → BOOK → RECEIVE TICKET → ATTEND → CHECK IN**

- **Attendees** search and filter upcoming events, book up to 10 tickets, see bookings grouped into upcoming, past and cancelled, cancel before the event starts, and open one QR pass per seat. A confirmation email carries a calendar file and a link back, never a ticket credential.
- **Admins** create, edit and delete events, add seats, and see every booking, attendee and sales total for an event. Event images are uploaded straight to Cloudinary.
- **Gate staff** scan a QR code with the phone camera or type a ticket in. The server answers with one of six outcomes (valid, already used, cancelled, invalid, wrong event, admission closed) and admits each ticket exactly once, even when two scanners race.

Sample events are labelled "Sample" everywhere they appear, and the site shows no invented counts or urgency.

### Highlights

- **Search and discovery.** Live suggestions with thumbnails and keyboard support, URL-backed filters (category, date range, price, sort) shown as removable chips, city shortcuts, and category and city pages that exist only while they have upcoming events.
- **Booking you can retry.** Every booking carries an `Idempotency-Key` bound to its parameters, so a retry after a timeout returns the original booking instead of creating a second one.
- **Accounts.** Email verification, password reset, an account page that lists signed-in devices and revokes them, and a generated profile picture (DiceBear Sprouts) that users can change.
- **Search-engine and share ready.** Each public page is delivered with its own title, canonical URL, Open Graph and Twitter tags and JSON-LD in the first HTML response. The sitemap and `robots.txt` are generated from the database, and private screens are `noindex`.

## Tour

**Choose an event and book.** Each event page leads with its artwork; the booking panel stays beside it on desktop and docks to the bottom of the screen on phones.

![An event page with the booking panel](docs/screenshots/event.webp)

**Receive a pass for every seat.** A booking of two tickets gives two passes, each with its own QR code and status.

![Booking confirmation with two QR passes](docs/screenshots/tickets.webp)

**Check people in from a phone.** Gate staff scan or type a ticket; the server decides, and a ticket is admitted once.

![Phone views of discovery, an event and a successful check-in](docs/screenshots/phones.webp)

**See who is coming.** Admins get sales, check-ins, seats left and the attendee list for each event.

![Admin event overview with attendees](docs/screenshots/admin.webp)

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React, Vite, TypeScript, Cloudflare Kumo, Tailwind CSS, React Router, TanStack Query, React Hook Form, Zod |
| Backend | Cloudflare Workers, Hono, Zod |
| Data | Cloudflare D1, Drizzle ORM |
| Auth | Better Auth (HttpOnly cookie sessions, database-backed rate limiting), Cloudflare Turnstile |
| Services | Cloudinary (event images), Resend (email), DiceBear (avatars, rendered in the browser) |
| Hosting | One Worker serving the SPA through Workers Static Assets and the API under `/api/*` |
| Tests | Vitest in the Workers runtime, Vitest with Testing Library, Playwright |
| CI/CD | GitHub Actions: format, lint, typecheck, tests, build, deploy, smoke test |

## Architecture

One Worker serves the single-page app and `/api/*` from the same origin, so session cookies never cross sites. The backend is layered: `routes/` handle HTTP and validation, `services/` hold the business rules and SQL, and `db/schema.ts` defines the tables. Zod schemas and DTO types shared by both sides live in `src/shared`.

```
src/
  web/      React app (pages, components, hooks, API client)
  worker/   Hono app: routes/ → services/ → db/schema.ts
  shared/   Zod schemas, DTO types, slugs, SEO rules
migrations/ Drizzle-generated SQL, applied with Wrangler
test/       Worker-runtime tests    e2e/  Playwright journeys
```

### Correctness under concurrency

D1 offers atomic `batch()` calls but no interactive transactions, so no rule is a read-check-write in application code.

- **Booking** decrements inventory with a conditional `UPDATE … WHERE available_seats >= ? AND starts_at > ?`. The booking and ticket rows are inserted in the same batch, guarded by `changes()`, so a failed decrement leaves nothing behind.
- **Cancellation** flips the booking from `confirmed` to `cancelled` and restores the seats in one guarded batch, so seats come back exactly once and a second cancel is rejected.
- **Check-in** is a single conditional `UPDATE` on the ticket, so concurrent scans admit it once.
- **Tickets** are `TKT1.<id>.<HMAC>`. Only the SHA-256 of the credential is stored, and the owner's QR is re-derived from `TICKET_SECRET`.
- **Money** is integer paise, **timestamps** are UTC epoch milliseconds, and a booking keeps an immutable snapshot of the price it was made at.

### Assumptions

Events have no end time, so admission stays open until 24 hours after the start. Events with bookings cannot be deleted. Editing an event never changes its seat counts; use add-seats. Sessions are signed cookie tokens rather than JWTs, and `POST /api/auth/register` and `/login` are aliases for Better Auth's email and password handlers.

## Getting started

Requires Node.js 22.

```bash
npm install
cp .dev.vars.example .dev.vars   # then fill in the values below
npm run db:migrate:local
npm run db:seed:local            # optional sample events
npm run dev                      # http://localhost:5173
```

### Configuration

Secrets live in `.dev.vars` locally (git-ignored) and as Worker secrets in production. Plain values live in `wrangler.jsonc`.

| Name | Kind | Purpose |
| --- | --- | --- |
| `APP_URL` | var | Public origin; the trusted origin for auth and the base of every canonical URL |
| `BETTER_AUTH_SECRET` | secret | Signs sessions (32+ characters) |
| `TICKET_SECRET` | secret | Derives ticket credentials (32+ characters) |
| `TURNSTILE_SITE_KEY` | var | Turnstile widget key; blank disables the check locally |
| `TURNSTILE_SECRET_KEY` | secret | Server-side Turnstile verification; Cloudflare's test secret `1x0000000000000000000000000000000AA` works locally |
| `CLOUDINARY_CLOUD_NAME` | var | Cloudinary cloud for event images |
| `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | secret | Sign direct uploads; without them the upload control is hidden |
| `RESEND_API_KEY` | secret | Sends email; without it no email is sent |
| `RESEND_FROM` | var | Sender address on a Resend-verified domain |
| `REQUIRE_EMAIL_VERIFICATION` | var | `true` in production; leave blank locally so sign-up works without a mail key |
| `LEGACY_HOST` | var | An old hostname that redirects (301) to `APP_URL` |

### Admin and staff accounts

Register through the app, then promote the account. There is deliberately no API for granting roles.

```bash
npm run admin:promote -- you@example.com admin          # or: staff
npm run admin:promote -- you@example.com admin --remote # production
```

### Database

Edit `src/worker/db/schema.ts`, run `npm run db:generate`, then apply with `npm run db:migrate:local` or `npm run db:migrate:remote`. `npm run db:seed:local` and `db:seed:remote` load the sample events, flagged `is_seed`.

## Testing

```bash
npm test             # Workers-runtime tests, then component tests
npm run test:e2e     # Playwright journeys (builds and serves on :5173)
npm run typecheck && npm run lint && npm run format:check
```

Backend rules run through the real Worker and D1, not a mocked layer. Concurrency tests fire requests in parallel and assert the invariants afterwards.

### Test report

Local run on `main`, 13 Dec 2026.

| Suite | Covers | Result |
| --- | --- | --- |
| `test/auth.test.ts` | Register and login, cookie flags, role escalation, CSRF, Turnstile | 7 / 7 |
| `test/account.test.ts` | Verification, reset, sessions, change-password, enumeration, throttles, body size, security log | 20 / 20 |
| `test/avatar.test.ts` | Random seeds, own-avatar-only updates, validation, admin view | 12 / 12 |
| `test/profile.test.ts` | Placeholder name from the email, own-name-only updates, validation | 15 / 15 |
| `test/redirect.test.ts` | Return-URL validation | 15 / 15 |
| `test/events.test.ts` | CRUD, add-seats, search, filters, sorting, pagination | 20 / 20 |
| `test/bookings.test.ts` | Booking, idempotency, rollback, concurrent bookings and cancels, ownership | 28 / 28 |
| `test/checkin.test.ts` | Tickets, verification, check-in, concurrent scans, admin views | 15 / 15 |
| `test/images.test.ts` | Cloudinary signing, asset verification, cleanup, outage | 11 / 11 |
| `test/email.test.ts` | Confirmation and cancellation emails, retries, provider failure | 7 / 7 |
| `test/calendar.test.ts` | iCalendar generation and escaping | 4 / 4 |
| `test/seo.test.ts` | Slugs, canonical URLs, titles, share images, indexing rules, JSON-LD | 27 / 27 |
| `test/discovery.test.ts` | Slug lookups, short-id uniqueness, cities, counts | 6 / 6 |
| `test/pages.test.ts` | Server-rendered tags, redirects, 404s, crawlers, sitemap, robots, private routes | 23 / 23 |
| **Workers runtime** | | **210 / 210** |
| `src/web/**/*.test.tsx` | Booking states, discovery, search suggestions, filter chips, cancellation, auth and recovery forms, account pages and menu, name prompt, tickets, scanner | **71 / 71** |
| Playwright | Register → book → ticket → check in; cancellation; role access; mobile home; SEO | **6 / 6** |

Lint, format check, typecheck and the production build are clean.

## CI/CD

`.github/workflows/ci.yml` runs on pull requests and on pushes to `main`:

1. **check**: format, lint, typecheck, Worker-runtime and component tests, production build.
2. **e2e**: the Playwright journeys.
3. **deploy** (pushes to `main` only, after both pass): applies remote D1 migrations, runs `wrangler deploy`, then smoke-tests the live site.

It needs two repository secrets: `CLOUDFLARE_API_TOKEN` (Workers and D1 edit permissions) and `CLOUDFLARE_ACCOUNT_ID`.

## Deploy to your own Cloudflare account

1. Log in: `npx wrangler login`.
2. Create the database and put its id in `wrangler.jsonc`: `npx wrangler d1 create tickets`.
3. Set `APP_URL`, `RESEND_FROM`, `CLOUDINARY_CLOUD_NAME` and the custom-domain `routes` in `wrangler.jsonc`. Create a Turnstile widget for the domain and set `TURNSTILE_SITE_KEY`.
4. Set each secret: `npx wrangler secret put BETTER_AUTH_SECRET`, then `TICKET_SECRET`, `TURNSTILE_SECRET_KEY`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` and `RESEND_API_KEY`.
5. Apply migrations and, if you want sample events, seed: `npm run db:migrate:remote`, `npm run db:seed:remote`.
6. Deploy: `npm run deploy`.
7. Register, then promote yourself with `npm run admin:promote -- you@example.com admin --remote`.

Images are uploaded from the browser to Cloudinary using parameters the Worker signs; the Worker then accepts only URLs inside that event's folder of the configured cloud. Until Cloudinary is configured, events show their category photo.

## Security

- Identity and role come only from the server-side session, never from a request body. Every privileged endpoint checks its own role, and ownership failures return 404 so records cannot be probed.
- Sign-up, sign-in, reset and verification-resend are protected by Turnstile (verified server-side) and by database-backed rate limits. Auth failures read the same for known and unknown addresses.
- Verification and reset links are single-use and expire after an hour; a reset revokes every session. Post-sign-in redirects accept same-site paths only.
- Passwords are hashed by Better Auth's maintained implementation; nothing was weakened to fit Workers CPU limits.
- Log lines never contain passwords, tokens, emails or ticket credentials.

To report a vulnerability, use GitHub's private vulnerability reporting for this repository rather than a public issue.

## Contributing

Conventions, invariants and the definition of done are in [AGENTS.md](AGENTS.md). In short: write the failing test first for backend rules, keep commits focused and conventional (`feat:`, `fix:`, `test:`, `docs:`, `chore:`, `refactor:`), and run typecheck, tests and build before pushing.

## Image credits

Sample-event photos are from [Unsplash](https://unsplash.com) and used under the [Unsplash License](https://unsplash.com/license): [concert](https://unsplash.com/photos/stage-light-front-of-audience-NYrVisodQ2M), [jazz](https://unsplash.com/photos/person-playing-trumpet-during-night-time-A10y2Eq7OHY), [sports](https://unsplash.com/photos/cricket-batsman-hitting-ball-on-field-dE3exzmYlKc), [comedy](https://unsplash.com/photos/laugh-neon-signage-imlD5dbcLM4), [workshop](https://unsplash.com/photos/pottery-wheel-with-clay-and-tools-ZSgWcW70cTs), [theatre](https://unsplash.com/photos/silhouette-of-three-performers-on-stage-p6rNTdAPbuk), [conference](https://unsplash.com/photos/man-speaking-in-front-of-crowd-RfiBK6Y_upQ), [festival](https://unsplash.com/photos/string-lights-during-night-time-Bwg5L-sks3g), [run](https://unsplash.com/photos/people-running-on-gray-asphalt-road-during-daytime-Y0woUmyxGrw), [summit](https://unsplash.com/photos/speaker-on-stage-addressing-large-audience-6vAjp0pscX0). Profile avatars use the "Sprouts" style by DiceBear (CC0 1.0).

## My AI Usage

**Tool:** Claude Code (model: Claude Sonnet 5.5), driven from a terminal in this repository.

**How it was used:** Claude Code did the hands-on work in this project: it read the specification and the Kumo, Better Auth and Cloudflare documentation, chose the architecture within the mandated stack, wrote the schema, API, React app, tests, CI workflow and docs, ran the test suites and builds, and deployed to Cloudflare. I directed it with the specification and follow-up instructions (for example switching image storage from R2 to Cloudinary, asking for Resend email, avatars and a Luma-style redesign, and supplying the Cloudinary, Cloudflare and Resend access it needed). Pages were checked in a real Chrome browser at desktop and phone widths.

**Workflow impact:** backend rules (events, booking, check-in, images) were written as failing tests first and committed as `test:` commits before the matching `feat:` commit; some commits bundle tests with implementation, and the first scaffold commit includes tests that were red at that point. The git history is the record. Concurrency and rollback behaviour is asserted by running requests in parallel against D1 in the Workers runtime.

**Limitations and mistakes caught during verification:** it first used a deprecated Workers test package and a Vite plugin major version that no longer reads `wrangler.jsonc`; it assumed R2 was available on the account (it was not); its first Cloudinary design trusted a client-supplied URL, which was replaced by server-side asset verification; several E2E failures came from rate limiting and Turnstile configuration rather than product bugs, and one CI-only failure came from a test selector that matched two links once the home page featured the next event; the avatar library version it first picked had no Sprouts style, so it moved to a newer one; and it could not verify stock-photo licences by itself, so the photos were chosen from Unsplash in a real browser and are credited above. Commits before the formatting change used one blank line, not two, before the co-author trailer.

The conversation export for this project is in `prompts/`: Claude Code's own session file in its original JSONL format. Credentials, account and session identifiers, email addresses and local paths were removed or masked, every UUID is replaced by a stable stand-in so message links still line up, and embedded screenshots are replaced by a placeholder.

## Status

Deployed and passing CI. A full sign-up on production (Turnstile plus email verification) has not been exercised by the automated tests, since headless browsers cannot pass Turnstile; it needs one manual run in a normal browser.
