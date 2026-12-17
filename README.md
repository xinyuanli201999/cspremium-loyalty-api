# Meridian Loyalty API

Express + PostgreSQL backend for the Meridian Corporate Gifts loyalty program.
Pairs with the `loyalty-frontend` Next.js app (dummy-data build) delivered earlier —
swap its `src/lib/dummy-data.ts` lookups for calls to this API when you're ready to connect them.

## Stack

- Express 5 + TypeScript
- PostgreSQL via `pg` (raw SQL, no ORM — see "Why not Prisma" below)
- Zod for request validation
- JWT (via `jsonwebtoken`) + `bcryptjs` for admin auth, issued as an httpOnly cookie and also returned in the response body for `Authorization: Bearer` use
- Multer for reward image uploads, served statically from `/uploads`

## Why not Prisma?

The spec calls for Prisma. In this sandboxed build environment, Prisma's engine binaries
couldn't be downloaded (network egress to `binaries.prisma.sh` was blocked), so the same
schema is implemented as hand-written SQL migrations plus a thin `pg` query layer in
`src/services/`. The database schema, table names, and columns match the spec's
"Database Schema" section exactly, so introducing Prisma later is a matter of pointing
`prisma db pull` at this database and generating a client — no data model changes needed.

## Getting started

```bash
npm install
cp .env.example .env   # adjust DATABASE_URL / JWT_SECRET as needed

# create the database (adjust user/host as needed)
createdb loyalty_db

npm run migrate         # applies SQL migrations in src/db/migrations
npm run seed             # demo admin + 8 customers + rewards + transaction history
npm run dev               # ts-node-dev, restarts on change — http://localhost:4000
```

Demo admin login after seeding:

```
email:    admin@meridiangifts.com
password: password123
```

Production build:

```bash
npm run build
npm start   # runs dist/server.js
```

## Project structure

```
src/
  config/       env loader, pg pool + transaction helper
  db/           SQL migrations, migration runner, seed script
  types/        shared TS types + snake_case→camelCase row mappers
  validators/   Zod schemas for every request body/query
  middleware/   auth (JWT), validate, upload (multer), error handler
  services/     business logic — the only layer that talks to the DB
  controllers/  thin HTTP layer — parses req, calls a service, shapes res
  routes/       Express routers, one per resource
  utils/        error classes, CSV/member-ID/reference helpers
  app.ts        Express app wiring (middleware + routes)
  server.ts     entrypoint — connects to DB, starts listening
```

Each layer only knows about the one below it: controllers never touch `pg` directly,
services never touch `req`/`res`. That's what makes the "swap SQL for Prisma later"
story realistic.

## Database schema

Matches the spec: `admins`, `customers`, `point_transactions`, `rewards`, `redemptions`,
`audit_logs`, plus a `member_id_seq` sequence that backs the `MEM000001` formatting.
Points columns have `CHECK (>= 0)` constraints so the database itself refuses to go
negative — the service layer also checks first so it can return a friendly 422 instead
of falling through to a raw constraint violation.

All money-touching writes (`addPoints`, `redeemPoints`, `registerCustomer`) run inside a
single `pg` transaction with `SELECT ... FOR UPDATE` on the customer row, so two
simultaneous point additions/redemptions for the same customer can't race each other.

## Membership tiers

Tier is computed from `total_earned` (lifetime points earned — redeeming never demotes
someone) by `tierForPoints()` in `src/utils/helpers.ts`:

```ts
if (totalEarned >= 900) return "VIP";
if (totalEarned >= 500) return "Gold";
return "Standard";
```

Tier names are `Standard` / `Gold` / `VIP` — originally `Silver` / `Gold` / `Platinum`,
renamed via `003_rename_tiers.sql` using `ALTER TYPE ... RENAME VALUE`, which updates
every existing customer's tier label in place with no data backfill needed (it's a
catalog-level rename, not a data migration). If you want to rename them again, that's
the pattern: add a new migration with `ALTER TYPE customer_tier RENAME VALUE 'Old' TO
'New';` for each label, then update the `CustomerTier` type in both
`loyalty-api/src/types/index.ts` and `loyalty-frontend/src/types/index.ts`, the
`tierForPoints()` return values above, and the `tier` enum in
`validators/index.ts`'s `updateCustomerSchema`. Nothing in the UI hardcodes tier names —
badges and labels all render `{customer.tier}` directly, so once the enum and types are
updated, the display follows automatically.

That's also the place to edit if you want different point thresholds. Tier is only
*recalculated* when points are added to a customer (`addPoints` in `pointsService.ts`),
so changing the thresholds doesn't retroactively update anyone until their next
transaction — unless you also run:

```bash
npm run recompute-tiers
```

This re-evaluates every customer against whatever's currently in `tierForPoints()` and
updates any that are out of sync. It's idempotent — safe to run repeatedly, and it only
touches rows that actually need to change (each change is printed to the console).

## API reference

Base URL: `/api`. Admin-only routes require either an `Authorization: Bearer <token>`
header or the `token` httpOnly cookie set on login.

### Auth
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/auth/register` | — | creates an admin account (use once, then disable/protect in production) |
| POST | `/auth/login` | — | `{ email, password }` → `{ user, token }` |
| POST | `/auth/logout` | — | clears the cookie |
| GET | `/auth/me` | admin | current session |

### Customer (public)
| Method | Path | Notes |
|---|---|---|
| POST | `/customer/register` | `{ name, phone, email? }`. 409 on duplicate phone |
| POST | `/customer/search` | `{ phone }` → single customer |
| GET | `/customer/card/:token` | → `{ customer, transactions }`, powers the public `/member/[token]` page — see "QR token security" below |

### Customer (admin)
| Method | Path | Notes |
|---|---|---|
| GET | `/customers` | query: `q, status, page, pageSize, sortBy, sortDir` |
| GET | `/customers/export/csv` | query: `q, status` (same filters as the list) — streams a CSV file |
| GET | `/customers/:id` | → `{ customer, transactions }` |
| POST | `/customers` | admin-created customer, same validation as public register |
| PUT | `/customers/:id` | partial update: `name, email, status, tier` |
| PATCH | `/customers/:id/deactivate` | |
| PATCH | `/customers/:id/reactivate` | |
| PATCH | `/customers/:id/regenerate-qr-token` | invalidates the current QR/card link, issues a new one |
| DELETE | `/customers/:id` | permanent — only allowed if the customer has zero point transactions; `409` otherwise |

### Points
| Method | Path | Notes |
|---|---|---|
| POST | `/points/add` | `{ customerId, points, reason, reference?, purchaseAmount?, notes?, date? }` |
| POST | `/points/redeem` | `{ customerId, points, rewardId?, notes? }`. 422 if `points > totalPoints` |

### Transactions
| Method | Path | Notes |
|---|---|---|
| GET | `/transactions` | query: `q, type, customerId, page, pageSize` |
| GET | `/transactions/export/csv` | same filters, streams a CSV file |

### Rewards
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/rewards` | — | optional `?status=active|inactive` |
| GET | `/rewards/:id` | — | |
| POST | `/rewards` | admin | |
| PUT | `/rewards/:id` | admin | partial update |
| DELETE | `/rewards/:id` | admin | |
| POST | `/rewards/:id/image` | admin | multipart `image` field, ≤5MB, jpeg/png/webp/gif |

### Dashboard & audit
| Method | Path | Notes |
|---|---|---|
| GET | `/dashboard` | stat cards + 6-month charts + recent transactions/members, all computed in SQL |
| GET | `/audit-log` | query: `page, pageSize` |

### Admins
| Method | Path | Notes |
|---|---|---|
| GET | `/admins` | list all admin accounts (no password field) |
| POST | `/admins` | `{ name, email, password }`. 409 on duplicate email |
| DELETE | `/admins/:id` | 403 if deleting yourself or the last remaining admin |

All error responses share the shape `{ "error": { "message": "...", "details"?: ... } }`.
Zod validation failures return `422` with `details` from `.flatten()`. Unique-constraint
violations (e.g. duplicate phone slipping past the app-level check) are caught in the
global error handler and converted to a `409` automatically.

## Status enforcement

Deactivating a customer (`PATCH /customers/:id/deactivate`) isn't just a filter label —
it's enforced everywhere that customer can be looked up or transacted against:

- `POST /customer/search` and `GET /customer/card/:token` (both public, no auth)
  return `403` with a clear message for an inactive customer instead of exposing their
  membership.
- `POST /points/add` and `POST /points/redeem` both refuse to run against an inactive
  customer, `403`, before touching the balance.
- Admin routes (`GET /customers/:id`, the customers list, etc.) are intentionally
  unaffected — an admin needs to see and manage inactive customers to reactivate them.

Reactivating (`PATCH /customers/:id/reactivate`) immediately restores all of the above.

## Deleting customers

`DELETE /customers/:id` is a genuine hard delete — not another status flag. Deliberately
restricted: **it only succeeds if the customer has zero rows in `point_transactions`**.

Why: `point_transactions` and `redemptions` both have `ON DELETE CASCADE` on
`customer_id`, so an unrestricted delete would silently wipe out that customer's entire
ledger — directly at odds with "transaction history immutable" from the original spec,
and genuinely risky for a system where 1 point = $1. A customer who's actually
transacted must be deactivated instead; their ledger is never touched.

This makes delete useful for exactly the case it's meant for — a duplicate signup, a
test account, someone who registered and never came back — while making it structurally
impossible to use it to quietly erase a real customer's history. The rejection (`409`)
names the customer and tells the admin to deactivate instead, so it reads as guidance,
not just a blocked action.

Deletion is audit-logged with the customer's member ID, name, and phone number captured
*before* the row is removed, since there's nothing left to look up afterward.

## QR token security

The public membership page originally looked customers up by `member_id` (`MEM000001`,
`MEM000002`, ...) — sequential and trivial to enumerate. Anyone could iterate the ID
space and pull every customer's full profile and transaction history without knowing
anything about them, no phone number required. That's now fixed:

- Every customer has a separate `qr_token` column — a 160-bit random value
  (`encode(gen_random_bytes(20), 'hex')`, generated by Postgres itself as the column
  default) with no relationship to `member_id` or insertion order. Guessing one isn't
  computationally feasible.
- The public lookup (`GET /customer/card/:token`) and the QR code on the membership
  card both use this token. `member_id` still exists and is shown on the card as a
  human-friendly reference (for admins, support conversations, invoices) — it just
  doesn't work as a lookup key anymore.
- `PATCH /customers/:id/regenerate-qr-token` (admin only) issues a fresh token,
  instantly invalidating the old one. Use this if a customer reports a lost or
  compromised physical card — the old card's QR code stops working the moment this
  runs. It's audit-logged like every other admin action.

This doesn't change the phone-search flow (`POST /customer/search`) — that's still an
intentional feature from the original spec (customers look themselves up by phone,
no login). If you want to harden that further, rate limiting the search/lookup
endpoints would be the next step; it isn't implemented here.

## Image uploads (S3)

`POST /rewards/:id/image` uploads to S3 rather than local disk — needed since local
disk doesn't survive a redeploy on most hosts, and multiple server instances wouldn't
share a local uploads folder anyway.

**Setup:**

```bash
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
S3_BUCKET_NAME=your-bucket-name
S3_PUBLIC_BASE_URL=          # optional — set if serving through CloudFront/a custom domain
```

These are all optional at the *server* level — the app starts and runs fine without
them. Only calling the upload endpoint without them configured fails, with a clear
`503` ("Image upload isn't configured yet...") rather than a crash.

**Bucket policy** — uploads intentionally don't set an ACL (buckets created since April
2023 default to ACLs disabled — "Bucket owner enforced" — and reject `PutObject`
requests that try to set one). Public read access comes from a bucket policy instead:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublicReadRewardImages",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::your-bucket-name/rewards/*"
    }
  ]
}
```

Attach that under the bucket's Permissions → Bucket policy. If you'd rather not make
anything in the bucket publicly readable at all, front it with CloudFront and signed
URLs instead — that's a bigger change than this app makes by default, but
`uploadService.ts` is the one place that would need to change (it already returns
`{ key, url }`, so switching `publicUrlFor()` to generate signed URLs on read instead of
a static public URL is a contained change).

**What happens on upload:** the file goes to `multer.memoryStorage()` (never touches
local disk), gets validated (JPEG/PNG/WEBP/GIF, ≤5MB — same limits as before), then
`uploadService.uploadBufferToS3()` puts it at `rewards/{timestamp}-{random}.{ext}` and
returns the public URL, which is what gets stored in `rewards.image`. Replacing an
existing image (or deleting the reward entirely) best-effort deletes the old S3 object
so they don't pile up — that cleanup never blocks the request that triggered it.

**Local `/uploads` static serving is still there** (`express.static` in `app.ts`) purely
for backward compatibility with any images uploaded before this feature existed. Nothing
new writes there anymore.

## Known simplifications

- No refresh tokens — the JWT is an 8h token, re-login after expiry.
- `POST /auth/register` is open and unauthenticated — it exists purely to bootstrap the
  first admin against an empty database. Once you've seeded or created your first admin,
  disable or remove this route; ongoing admin creation should go through `POST /admins`
  (requires an existing admin's token) instead.

## Fixed-dollar vouchers

Run `npm run migrate` before deploying the API. For integration tests, set
`DATABASE_URL` to a migrated development/test database and run `npm test`.
The tests create temporary customers, transactions and vouchers and clean them up.

All routes below require an admin session. Responses use the existing `data` envelope.

1. Create a template with `POST /api/vouchers` and
   `{"name":"Welcome","amount":10,"validityDays":30,"pointsCost":1000}`.
   Validity defaults to 30 days from issuance. Omit pointsCost for gift-only vouchers.
   List templates with `GET /api/vouchers`.
2. Send `{"customerId":"<uuid>","voucherId":"<template uuid>"}` to
   `POST /api/vouchers/issue` for a free gift or `POST /api/vouchers/exchange`
   to spend the configured points. Both return the individual voucher's code.
3. Get codes and usage history with `GET /api/customers/:id/vouchers`.
   The public membership card shows voucher summaries without codes.
4. Preview with `POST /api/vouchers/validate`, then confirm once with
   `POST /api/points/add` using the same request body for each.

```json
{"customerId":"<uuid>","voucherCode":"<issued code>","purchaseAmount":15}
```

Send the gross price in dollars with at most two decimal places. Omit points.
The server rechecks ownership, availability and expiry at checkout. A $10
voucher on $15 records $5 paid and earns 5 points. Only whole dollars paid
earn points. A voucher can cover the full purchase, with no change or remaining
credit. The response includes a voucher breakdown alongside the customer and
transaction. Existing manual point awards without a voucher are unchanged.
