# Boutiqaat Offline Sales

A standalone Next.js prototype (no Odoo) implementing two store operations
workflows, built to deploy on Vercel with a hosted Postgres database:

- **Module 1 — Store Replenishment Request (PO)**: draft a request per
  store, add lines, confirm it and see requested vs. confirmed quantity
  side by side.
- **Module 2 — Store Receiving (GRN)**: scan shipments into boxes,
  reconcile discrepancies, and recount with a full audit trail.
- **Module 3 — Access Control (store scoping)**: every store dropdown/list
  in Modules 1 and 2 is hard-filtered to the stores a user has an active,
  ticket-authorized grant for.

External systems referenced in the spec (OFS, WMS Lot Moderator, BC, LMS)
do not exist yet. Every integration point that stands in for one of them is
marked in code with a comment of the form:

```
# MOCK: replace with real API call to <system>
```

grep for `MOCK:` under `lib/` to find all of them (stock availability
check, lot/serial validation).

## Tech stack

Next.js 16 (App Router) + TypeScript, Prisma 6 + PostgreSQL, Tailwind CSS,
Vitest. Auth is a minimal email/password + signed session cookie (no
external identity provider) — sufficient for a prototype, not production
SSO.

## Local setup

1. Install dependencies:
   ```
   npm install
   ```
2. Create `.env` from `.env.example` and fill in `DATABASE_URL` /
   `AUTH_SECRET`. For local Postgres without Docker:
   ```
   npx prisma dev --name boutiqaat --port 51300 --db-port 51301 --shadow-db-port 51302
   ```
   This prints a `DATABASE_URL` — copy it into `.env` (keep
   `&pgbouncer=true` appended; the local dev proxy needs it to avoid
   prepared-statement conflicts). Alternatively, use a free
   [Neon](https://neon.tech) or [Supabase](https://supabase.com) project.
3. Apply migrations and seed demo data:
   ```
   npx prisma migrate deploy
   npm run db:seed
   ```
4. Run the app:
   ```
   npm run dev
   ```
5. Log in with one of the seeded users (see `prisma/seed.ts`):
   - `salmiya.user@boutiqaat.test` / `password123` — access to Salmiya Store only
   - `hawally.user@boutiqaat.test` / `password123` — access to Hawally Store only
   - `noaccess.user@boutiqaat.test` / `password123` — no store access (every list should be empty)
   - `admin@boutiqaat.test` / `admin123` — superuser, can grant/revoke store access at `/admin/store-access`

## Tests

```
npm test
```

Runs against the same `DATABASE_URL` as the dev server (integration tests,
not mocked Prisma) — covers store scoping, the FIFO/no-backorder cap on
confirm, the scan-flow guards (unexpected item, over-scan, lot/serial
validation), the discrepancy-reason gate on Finish Box, and the
recount → append-only correction flow.

## Deploying to Vercel

1. Push this repo to GitHub and import it in Vercel.
2. Provision Postgres: the simplest path is Vercel's Neon integration
   (Storage tab → Create Database → Neon), which sets `DATABASE_URL`
   automatically. Otherwise create a Neon/Supabase project yourself and add
   `DATABASE_URL` + `AUTH_SECRET` under Project Settings → Environment
   Variables. Use Neon's **pooled** connection string and keep
   `&pgbouncer=true` on it (serverless functions open many short-lived
   connections; without pooling you'll exhaust Postgres' connection limit).
3. Vercel's build runs `npm install` (which triggers `prisma generate` via
   `postinstall`) then `npm run build`, which itself runs
   `prisma migrate deploy` before `next build` — so every deploy applies
   any new migrations automatically. No extra Vercel config is required.
4. Re-run `npm run db:seed` once against the production `DATABASE_URL` if
   you want the same demo data there (`DATABASE_URL=... npm run db:seed`).

## Known simplifications vs. the real system

- **No stock reservation.** Confirming a replenishment request does not
  deduct from `Product.qtyAvailable`. The real OFS deducts sellable stock
  at approval time; doing that safely here would need a reservation /
  unreservation mechanism (e.g. on reject or line edits), which is out of
  scope for this prototype. This is called out in
  [`lib/replenishment.ts`](lib/replenishment.ts).
- **Barcode = SKU.** The scan flow matches the scanned string directly
  against `Product.sku` rather than a real GTIN/barcode lookup.
- **Auth is intentionally minimal** — a signed cookie, no SSO/OAuth,
  suitable for this prototype only.

## Out of scope (per spec)

Real integration with OFS/BC/WMS/LMS or the Lot Moderator API, vehicle/driver
allocation, Koreatown-specific offline WMS, and demand forecasting /
auto-replenishment are all intentionally not implemented.
