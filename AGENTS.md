# AGENTS.md

Event Ticket Booking System ("Gatepass"). Journey: DISCOVER → EXPLORE → BOOK → RECEIVE TICKET → ATTEND → CHECK IN.
The supplied Incubyte specification (TDD Kata: Event Ticket Booking System) is the source of truth for functional requirements. QR tickets and check-in are enhancements and must never compromise core booking.

Out of scope: payments, waitlists, ticket transfers, seat maps, organizer hierarchies.

## Stack and layout
- One Cloudflare Worker serves the SPA (Workers Static Assets) and the API under `/api/*` (same origin). Free plan only.
- Frontend `src/web`: React, Vite, TypeScript, Cloudflare Kumo + Tailwind, React Router, TanStack Query, React Hook Form + Zod. Kumo semantic tokens only, no `dark:`; verify component props against `node_modules/@cloudflare/kumo/ai/component-registry.json`.
- Backend `src/worker`: Hono, Zod at API boundaries, Drizzle on D1, Better Auth (cookie sessions). Layers: `routes/` (thin HTTP) → `services/` (business rules, SQL) → `db/schema.ts`.
- `src/shared`: Zod schemas and DTO types used by both sides. Backend tests in `test/` (Vitest in the Workers runtime), component tests beside the code in `src/web/**/*.test.tsx` (jsdom), E2E in `e2e/` (Playwright).
- Infra config lives in `wrangler.jsonc`; use Wrangler (not `cf`) for this project. Do not add KV, Durable Objects, Queues, Workflows, Redis or external hosting. Cloudflare Access is not a substitute for app auth.
- Public pages (`/`, `/events/*`, `/categories/*`, `/cities/*`, `sitemap.xml`, `robots.txt`) and the private SPA routes are answered by the Worker first (`run_worker_first` in `wrangler.jsonc`; `routes/pages.ts`), which injects SEO tags into the `<!--seo:start-->…<!--seo:end-->` region of `index.html`. Add new public routes there and to `run_worker_first`. SEO rules live in `src/shared/seo.ts`; never build canonical URLs elsewhere. Event URLs end in the first 8 hex characters of the id (unique index `events_short_id_idx`): never key a URL on the mutable name. The crawler markup it puts in `#root` is a `<main data-prerender>`; the inline style in `index.html` keeps it out of sight until React replaces it (a `noscript` rule shows it without JavaScript), so visitors never see it unstyled.
- Event images use Cloudinary (signed direct uploads, Worker holds the secret; no R2). Email uses Resend (`RESEND_API_KEY` secret, `RESEND_FROM` var): sent via `waitUntil` after the response, failures swallowed, never carries ticket credentials. Sample-event photos are Unsplash images in `public/seed/` (each with a 1200x630 `-og.jpg` twin for link previews). Turnstile protects login and registration.

## Design direction
Editorial and event-first, in the spirit of Luma for event pages and District for browsing: artwork leads, typography carries hierarchy, a restrained neutral palette, and few frames, pills or shadows. Event cards are `EventCard` (image, date, title, venue, price; no boxed card); use the same aspect ratio everywhere and a skeleton with the same footprint while loading. No fake counts, scarcity or controls that do nothing. Kumo supplies accessible primitives; product-specific blocks (cards, hero, search, ticket pass) are our own components.
- Search (`components/SearchBox.tsx`) is an ARIA combobox: debounced, keyboard-navigable, shows only suggestions that match the current text, and never invents entries. Filters live in the URL (`Home.tsx`) and appear as removable chips.
- Avatars are DiceBear Sprouts rendered in the browser (`lib/avatar.ts`) from a random per-account `avatar_seed`. The seed is set server-side, only the owner can change it (`PUT /api/me/avatar`), and it must never be derived from an id or email.
- Sign-up asks for an email and a password only. The account's name starts as a placeholder derived from the address (`shared/displayName.ts`); `NamePrompt` asks once after sign-in, "Not now" hides it for the session, and the account page can always change it (`PUT /api/me/profile`).
- The signed-in person's links live behind the avatar menu (`AccountMenu`); Sign out is never a bare header button. Account settings are separate routes (`/account`, `/account/password`, `/account/devices`) so each concern has its own address.

## Invariants (keep covered by tests)
- Unique event code; seats are integers ≥ 1 and never exceed availability; inventory never negative; invalid or failed requests change nothing.
- Money in integer paise; timestamps UTC epoch ms; the price on a booking is an immutable snapshot.
- No booking or cancellation once the event has started; only the owner cancels; cancelling twice is rejected; cancellation restores seats exactly once.
- D1 has atomic `batch()` but no interactive transactions: use conditional UPDATEs and `changes()`-guarded batches (see `services/bookings.ts`), never read-check-write in application code.
- Booking requires an `Idempotency-Key`, scoped per user and bound to the request parameters.
- Tickets: one per seat, status separate from booking status, credential is an opaque HMAC-based value, only its SHA-256 is stored, never logged. Redemption is one conditional UPDATE; cancelled or used tickets are refused.

## Security
- Identity and role come only from the server-side session; never from the request body. Role cannot be set via any API.
- Every privileged endpoint enforces its own role check; ownership failures return 404, not 403.
- Validate all input with Zod; parameterized SQL only; safe error bodies (no stack traces). No tokens in localStorage; never disable CSRF/trusted-origin checks.
- Turnstile is verified server-side and fails closed once a site key is configured. Better Auth rate limiting is database-backed; app-level limits (`worker/rate-limit.ts`) use the same table. New accounts must verify their email (`REQUIRE_EMAIL_VERIFICATION` in `wrangler.jsonc`; blank it in `.dev.vars` locally). Reset and verification links are single-use and expire after an hour, resets revoke every session, and auth failures never reveal whether an account exists. Post-sign-in redirects go through `shared/redirect.ts`. Security log lines (`worker/security-log.ts`) must never contain passwords, tokens, emails or ticket credentials.
- Do not weaken password hashing to fit Workers CPU limits. Sign-in, reset and verification-resend are throttled per account as well as per IP (`index.ts`).
- Secrets: `.dev.vars` locally (ignored), Worker secrets in production (`BETTER_AUTH_SECRET`, `TICKET_SECRET`, `TURNSTILE_SECRET_KEY`). Never commit them.

## Code conventions
Frontend imports use the `@/` alias (= `src/web`) and `@shared/` (= `src/shared`), declared in `tsconfig.web.json` and `vite.config.ts`; prefer them over `../../` chains in code you touch, and leave nearby relative imports alone. Strict TypeScript, no `any` shortcuts, no suppressed errors, no dead code or speculative abstractions, no unrelated refactors. Comments explain non-obvious reasons only. Do not delete or weaken tests to get green.

## Commands
- `npm run dev` · `npm run build` · `npm run typecheck` · `npm run lint` · `npm run format` (Biome) · `npm test` (Workers-runtime tests, then jsdom component tests) · `npm run test:e2e` (builds, serves on :5173)
- Schema: edit `src/worker/db/schema.ts`, `npm run db:generate`, apply with `db:migrate:local` / `db:migrate:remote`. Never run test fixtures against production D1.
- Grant roles with `npm run admin:promote -- <email> [admin|staff] [--remote]`; there is intentionally no API for it.
- Seed sample events (flagged `is_seed`): `npm run db:seed:local` / `db:seed:remote`.
- After editing `wrangler.jsonc`: `npm run cf-typegen`.

## Workflow
- Red → Green → Refactor for backend logic; commit the failing test before the implementation when practical. Never claim a test passed without running it.
- Before finishing a change: typecheck, unit/integration tests, build, and E2E for UI flows.
- Commits: focused, conventional (`feat:`, `fix:`, `test:`, `docs:`, `chore:`, `refactor:`). Do not rewrite history unless the owner explicitly asks (for example to remove a leaked secret). AI-assisted commits end with two blank lines, then the real tool identity, e.g. `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Deploy: pushes to `main` deploy via `.github/workflows/ci.yml` after checks pass (secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`); manual: `npm run deploy` (build + `wrangler deploy`) to `gatepass.swarooppatil.com`. Apply remote migrations deliberately first. Smoke-test the live site afterward.
- Keep committed docs to `README.md`, `AGENTS.md` and `prompts/`. Put scratch notes in `.git/info/exclude`d files, not here.

## Delivery obligations
Deadline: 10:00 PM IST, 13 Dec 2026. Deliver: public repo or git bundle, README (setup, screenshots, test report, `My AI Usage`), complete unedited AI conversation exports in `prompts/` (credentials/personal data may be redacted), live deployment, CI/CD via GitHub Actions (format, lint, typecheck, tests, build; deploy from the production branch only after checks pass).
