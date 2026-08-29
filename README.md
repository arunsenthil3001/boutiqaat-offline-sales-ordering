# Boutiqaat Offline Sales

A standalone Next.js prototype (no Odoo) implementing two store operations
workflows, built to deploy on Vercel with a hosted Postgres database:

- **Product Catalog**: the SKU master list that populates every SKU
  dropdown in the app. Upload a `sku, name` file (`/products`) to add or
  update SKUs — upload never deletes, so a SKU already in use on a request
  is safe. This is deliberately a separate, standalone catalog rather than
  something inferred from request data, since the same SKU list is reused
  across every request.
- **Module 1 — Store Replenishment Request (PO)**: raise a request for a
  store (just a store picker + button), then add its lines on the
  request's own page — either "Add one SKU" (a dropdown sourced from the
  Product Catalog above + a qty) or "Upload a file" (a `sku, qty` file,
  merging into an existing line rather than duplicating it). Store ops
  only ever sets `requestedQty` — priority is a brand-level backend
  concern, not something store ops sets. Then **Submit** it, then
  **Confirm** it by uploading the WMS confirmation file (`.xlsx` or
  `.csv`, see format below) once OFS's confirmation email arrives.
  Confirming auto-creates the matching receiving shipment(s).
- **Module 2 — Store Receiving (GRN)**: scan a single barcode per item —
  expected lot/serial is already known (carried forward from the
  replenishment confirmation), so there's nothing to type in. A discrepant
  line's gap can be split across multiple reasons with their own
  quantities (e.g. expected 100/scanned 80 → 10 missing + 10 damaged, not
  one reason for the whole shortfall) before Finish Box will allow
  completion. Recount reopens a box for correction with a full audit
  trail. Every scan attempt (matched, unexpected, or already-complete) is
  logged; a TO's Scan Log, Validation Summary, and TO Report are viewable
  in-app and downloadable as `.xlsx`, matching the WMS's own export
  formats exactly.
- **Module 3 — Access Control (store scoping)**: every store dropdown/list
  in Modules 1 and 2 is hard-filtered to the stores a user has an active,
  ticket-authorized grant for.

External systems referenced in the spec (OFS, WMS Lot Moderator, BC, LMS)
don't have real APIs yet. The real interim MVP process for replenishment
confirmation is a human one (OFS emails a confirmation, store ops uploads
the WMS excel) — that part is real, not mocked. What's actually mocked is
flagged inline with a comment of the form:

```
// MOCK: replace with real API call to <system>
```

grep for `MOCK:` under `lib/` to find them.

## Tech stack

Next.js 16 (App Router) + TypeScript, Prisma 6 + PostgreSQL, Tailwind CSS,
Vitest. Auth is a minimal email/password + signed session cookie (no
external identity provider) — sufficient for a prototype, not production
SSO.

**Database connection**: [`@prisma/adapter-neon`](https://www.prisma.io/docs/orm/overview/databases/neon)
is used whenever `DATABASE_URL` points at actual Neon infrastructure
(detected by hostname), talking to Neon over its HTTP/WebSocket proxy
instead of raw TCP. A plain TCP `PrismaClient` pays real, consistent
latency on serverless: every cold Vercel invocation needs a fresh
TCP+TLS+Postgres-auth handshake against Neon's pooler, on top of Neon's
own compute cold-start if it had scaled to zero -- that was the dominant
cost behind slow page loads, not application code (it showed up as
multiple seconds *per query*, even on repeat requests against an already
warm compute). The adapter is skipped for local dev against a non-Neon
Postgres (e.g. `prisma dev`'s local proxy), which doesn't speak Neon's
protocol -- see `lib/prisma.ts`.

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
not mocked Prisma) — covers store scoping, product catalog upload
(creates new SKUs, updates existing ones rather than duplicating, rejects
an empty file), bulk line upload (merges into an existing line rather
than duplicating it, rejects unknown SKUs and an uploader_id that doesn't
match the session), the submit/confirm-via-excel
flow (confirmedQty = sum of QTY per SKU, rejection of missing/unknown SKUs,
multi-TO/multi-box auto-creation grouped by Transfer Order No → Box →
product+barcode), the scan-flow guards (unexpected item, over-scan,
multiple lot/serial lines per product, every attempt logged), the
multi-reason discrepancy split gate on Finish Box, and the recount →
append-only correction flow (including that adjusting a line's quantity
clears its now-stale discrepancy splits).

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

## Product catalog upload format (`/products`)

What actually populates the SKU dropdown everywhere else. Required
columns (case/spacing-insensitive): `sku`, `name`. Optional: `brand`,
`tracking` (one of `none`/`lot`/`serial`, defaults to `none`). `.xlsx` or
`.csv`. Upload is an upsert by `sku` — never deletes, so re-uploading a
shorter list doesn't remove SKUs already in use on existing requests.

## Bulk line upload format (a request's own page)

For entering a whole request's worth of SKUs at once instead of one at a
time via "Add one SKU". Required columns (case/spacing-insensitive):
`sku`, `qty`. Optional: `uploader_id` — if present, it's cross-checked
against the authenticated session's id/email (not used for attribution,
which always follows the session) purely as a sanity check against
uploading the wrong file. `.xlsx` or `.csv`. A row for a SKU that already
has a line on the request adds to its `requestedQty` instead of
duplicating the line. Every SKU referenced must already exist in the
Product Catalog above.

## Confirmation excel format

`.xlsx` or `.csv` — matches the real WMS export format (validated against
an actual sample file), not a simplified placeholder. Required columns
(header matching is case/spacing-insensitive): `Item No` (SKU), `QTY`,
`Box`, `Transfer Order No`. Optional: `Barcode` (composite scan code, e.g.
`MU-00016056_LOT00134741` — this is literally what gets scanned during
receiving) and `Expiry Date`.

One row per (box, SKU, lot/serial) with an explicit `QTY` — not one row per
physical unit. `confirmedQty` on a request line is the sum of `QTY` across
every row matching that line's product. Every requested line needs at
least one matching row; unknown SKUs or missing lines are rejected rather
than silently ignored.

Rows are grouped by `Transfer Order No` into separate receiving TOs (named
with the real WMS number, not a generated one — a single upload can create
several TOs if it spans multiple transfer orders), then by `Box` into
boxes, then by (SKU, `Barcode`) into box lines. Receiving's scan flow
matches a scanned value against a line's expected `Barcode` first, falling
back to a bare SKU match.

## Receiving reports

On a TO's detail page, three tabs mirror the WMS's own export formats
exactly (same column names/order), each with an "Export .xlsx" download:

- **Scan Log** — every scan attempt (`Result`: OK / unexpected item /
  already at expected qty), tagged with `Recount_ID` (the box's recount
  generation) so you can tell which pass a scan belongs to.
- **Validation Summary** — per line, `Warehouse_Confirmed_QTYs` (expected)
  vs. `KT_Confirmed_QTYs` (scanned), `Difference`, `Line_Status`
  (Full Qty/Shortage/Excess), `Box_Status`, and `Expiry_Status` (Expired /
  Below 3 Months / OK) computed against the current date.
- **TO Report** — the same as Validation Summary minus `Expiry_Status`,
  intended as the final closing report once the whole TO is done (though
  it's viewable at any time, not gated on completion).

## Known simplifications vs. the real system

- **Barcode = SKU for non-lot items.** Where the confirmation excel has no
  `Barcode` value for a line, the scan flow falls back to matching
  `Product.sku` directly rather than a real GTIN/barcode lookup.
- **Scan Log's `Expiry_Date` column is always blank.** A scan event
  references a product, not a specific box line, so when a product has
  multiple lines with different expiry dates (e.g. two different lots)
  there's no single correct value to show without ambiguity.
- **Auth is intentionally minimal** — a signed cookie, no SSO/OAuth,
  suitable for this prototype only.

## Out of scope (per spec)

Real integration with OFS/BC/WMS/LMS or the Lot Moderator API, vehicle/driver
allocation, Koreatown-specific offline WMS, and demand forecasting /
auto-replenishment are all intentionally not implemented.
