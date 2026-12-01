# BookHaven

[![Continuous Integration](https://github.com/Raksj12/Software-Engineering-Project/actions/workflows/ci.yml/badge.svg)](https://github.com/Raksj12/Software-Engineering-Project/actions/workflows/ci.yml)

**A web-based online bookstore marketplace connecting independent booksellers with readers.**

BookHaven lets sellers list books for sale, lets buyers search, browse, and purchase those listings, and gives a platform administrator control over listing quality through a review-and-approval workflow. It's being built from scratch as a full-stack e-commerce web application for CSE 4214.

---

## Table of Contents

- [About the Project](#about-the-project)
- [Team](#team)
- [Core Concept](#core-concept)
- [User Roles](#user-roles)
- [Current MVP Feature Set](#current-mvp-feature-set)
- [Sprint Scope](#sprint-scope)
- [Sprint 5 Completion](#sprint-5-completion)
- [Tech Stack](#tech-stack)
- [System Architecture](#system-architecture)
- [Getting Started](#getting-started)
- [Project Structure](#project-structure)
- [Nonfunctional Requirements](#nonfunctional-requirements)
- [Requirements Traceability](#requirements-traceability)
- [Roadmap](#roadmap)
- [Documentation](#documentation)
- [License / Course Notice](#license--course-notice)

---

## About the Project

Small and independent booksellers often don't have the resources to build their own online storefront. BookHaven gives them a simple, low-cost way to reach readers without that overhead, while giving the platform operator (the administrator) control over listing quality, content, and trust through a mandatory review step before any listing goes live.

At a high level, BookHaven is a three-sided marketplace:

- **Sellers** list books with a title, author, ISBN, genre, condition, description, cover image, price, and stock level.
- **Buyers** search and browse those listings, purchase books, leave reviews, request returns, and maintain a wishlist.
- **Administrators** review every new or edited listing before it's published, screening for prohibited content and validating details like ISBN format, so buyers only ever see accurate, appropriate listings.

## Team

**Team BookHaven** — Cindy Cardona-Felix, Rakshit Jaiswal, Jalil Jimenez, Everett Wappler

## Core Concept

Every book on BookHaven moves through a simple lifecycle:

```
Seller creates/edits a listing
        │
        ▼
   Pending Review  ──(Admin rejects)──►  Rejected (hidden, seller notified with reason)
        │
   (Admin approves)
        │
        ▼
    Published  ──►  visible to Buyers in search/browse  ──►  purchasable
```

This review gate is central to the product: nothing a seller submits is visible to buyers until an administrator has explicitly approved it, and re-editing a published listing's title, description, or ISBN sends it back through review automatically.

## User Roles

| Role | Can do | Requires |
|---|---|---|
| **Buyer** | Register/login, search & browse, cart & checkout, request returns/refunds, write reviews, manage a wishlist | Account (self-registered) |
| **Seller** | Register/login, create/edit/remove listings, fulfill & ship orders, cancel orders, issue refunds | Account (self-registered) |
| **Administrator** | Review pending listings and accounts, approve/reject with a reason, moderate reviews, maintain the prohibited-content word list | Account (created directly by the platform operator, not self-registered) |

## Current MVP Feature Set

The original SRS defines nine system features, REQ-1 through REQ-57. Sprint 4
delivers the local MVP subset described in
[`docs/SRS_Update.md`](./docs/SRS_Update.md). The original PDF remains the
historical requirements baseline; deferred items are not claimed as completed.

1. **User Account Management** — registration (Buyer/Seller), login/logout, fixed-lifetime development tokens, and permitted profile editing. Account type can't be changed after registration.
2. **Book Listing Management** — sellers create, edit, and remove their own listings. ISBN is validated (ISBN-10/13 checksum) before submission. Zero-stock listings are auto-labeled "Out of Stock" and can't be added to a cart.
3. **Listing Review and Approval** — admins work a "Pending Review" queue ordered by submission date, approve or reject (with a required reason) each listing, and get an automatic flag if a listing's title/description matches a maintained prohibited-word list. ISBNs are re-validated at review time.
4. **Search and Browse** — buyers search published listings by title, author, genre, or ISBN, or browse by genre. Results are sorted alphabetically by title; unmatched searches show a clear "no results" message.
5. **Shopping Cart and Checkout** — add/remove cart items with live subtotal updates, login-gated checkout, order creation, transactional stock updates, and development payment-format validation. No real payment gateway is connected.
6. **Returns and Refunds** — buyers can request a refund with a reason, and sellers or administrators can approve or deny it. The demo updates local order/refund state; it does not issue a real payment refund.
7. **Order Fulfillment** — sellers process physical orders, attach carrier/tracking information, mark delivery, or cancel eligible orders. The marketplace supports physical book fulfillment.
8. **Reviews and Ratings** — a buyer can leave one star rating + written review per book, but only after their order for that book is marked "Delivered." Every review is screened against the prohibited-content list before publishing.
9. **Wishlist** — buyers save books for later, get notified of duplicates instead of creating them, and see saved-but-now-unavailable books marked rather than silently removed.

## Sprint Scope

### Sprint 1 — Account → listing → moderation core

- ✅ **User Account Management** (§3.1, REQ-1–7) — registration, login/logout, session handling, profile editing, role-based redirect
- ✅ **Book Listing Management** (§3.2, REQ-8–14) — seller-side create/edit/remove, ISBN validation, out-of-stock handling
- ✅ **Listing Review and Approval** (§3.3, REQ-15–20) — admin review queue, approve/reject with reason, prohibited-content flagging, ISBN re-validation

### Sprint 3 — Full development through the purchase confirmation screen

The goal of Sprint 3 is to get the web app all the way to the final confirmation button of a buyer's purchase. Deliverables:

| Area | What's included |
|---|---|
| **Admin features** | Admin-only pages; review all account statuses; approve, disable, and re-enable buyers and sellers; permanently delete accounts only when they have no listings, orders, refunds, or reviews; protect administrator accounts; moderate products and prohibited content |
| **Buyer features** | Buyer-only pages; browse products; cart; checkout flow up to the final confirmation button; wishlist; write reviews |
| **Seller features** | Seller-only pages; create, view, edit, and delete products bound to the logged-in seller's account |
| **Authentication & authorization** | Login for all three roles; server-side role-based access control that denies pages a user isn't allowed to see; custom 404 page |
| **Data population script** | Seed script that loads test users (all roles), products in each status, reviews, wishlist items, and prohibited words |
| **Image/file storage** | Upload, store, and serve product cover images |

The Sprint 4 scope revision supersedes this earlier planning note. Checkout
completion, order history, refunds, and fulfillment are now included in the
local MVP. Production payment processing and the
other deferred items are listed in [`docs/SRS_Update.md`](./docs/SRS_Update.md).

## Sprint 5 Completion

Sprint 5 includes the required seller warehouse webhook integration, request
validation across API routes, and security-focused integration tests. Sellers
can configure and test their own signed warehouse endpoint; webhook settings
and signing secrets are private to the authenticated seller.

**TA-assigned requirements:** seller warehouse webhook support, API input
validation before route/database work, and security testing.

**Group self-assigned enhancements (three):**

1. **Wishlist usability:** book details and stock visibility, add-to-cart
   actions, unavailable-item handling, and removal confirmation preferences.
2. **Order history tools:** search by title/order number, refund filtering,
   date sorting, and visible refund deadlines.
3. **Refund and store-credit workflow:** refund request validation and
   decisions, refund destinations, store-credit balance display, and credit
   use at checkout.

Verification evidence and the current results are recorded in
[`docs/TestPlan.md`](./docs/TestPlan.md),
[`docs/TestCases.md`](./docs/TestCases.md), and
[`docs/TestCase_Results.csv`](./docs/TestCase_Results.csv).

## Tech Stack

Per the SRS's Operating Environment (§2.4), development and testing run on `localhost`:

| Layer | Technology |
|---|---|
| Frontend | Web client, modern browser (Chrome, Firefox, Safari, Edge — current + previous major version), JavaScript required |
| Backend | Node.js + Express |
| Database | PostgreSQL (local instance for development) |
| Image storage | Cover images stored in PostgreSQL and served by the Express API |
| Payments | Development payment-format validation; no real charge is made |
| Notifications | In-app notifications used by the local MVP |

## System Architecture

```
 ┌──────────────┐    ┌───────────────┐    ┌───────────────┐
 │ Buyer Client │    │ Seller Client │    │  Admin Client  │
 └──────┬───────┘    └───────┬───────┘    └───────┬───────┘
        │                    │                     │
        └────────────────────┼─────────────────────┘
                              ▼
                    ┌───────────────────┐
                    │ Application Server │  (Node.js + Express)
                    └─────────┬──────────┘
                 ┌────────────┼─────────────┐
                 ▼                          ▼
      ┌─────────────────────┐      ┌──────────────────┐
      │ PostgreSQL Database │      │ Payment Gateway  │ (external)
      └─────────────────────┘      └──────────────────┘
```

All three client roles (Buyer, Seller, Admin) talk to a single Express application server, which enforces role-based access control (a Buyer can never hit Seller listing-management routes; a Seller can never touch another Seller's listings; only Admins can reach the review queue) and is the only component that talks to the database and the external payment gateway.

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (LTS release)
- [PostgreSQL](https://www.postgresql.org/download/) running locally
- npm (comes with Node.js)

### Setup from a clean clone

The following steps use Windows PowerShell and clone the default `main`
branch. Install Node.js LTS and PostgreSQL first, and make sure the PostgreSQL
service is running.

```powershell
git clone https://github.com/Raksj12/Software-Engineering-Project.git
cd Software-Engineering-Project

# Install dependencies from the committed lockfiles
cd backend
npm ci
cd ..\frontend
npm ci
cd ..\backend
```

Copy the example configuration and edit it with your local PostgreSQL
credentials. At minimum, set `DB_USER`, `DB_PASSWORD`, and a private random
`AUTH_SECRET`. Keep `.env` local; do not commit it.

```powershell
Copy-Item .env.example .env
notepad .env
```

Create the database once, using the same PostgreSQL user configured in
`backend\.env`:

```powershell
psql -U postgres -c "CREATE DATABASE bookhaven;"
```

If PowerShell says `psql` is not recognized, run it using the PostgreSQL
installation path instead, for example:
`& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -c "CREATE DATABASE bookhaven;"`
Change `18` to the installed PostgreSQL version if needed.

The seed command applies the database schema and creates development accounts
and sample listings:

```powershell
npm run db:seed
```

> **Warning:** `npm run db:seed` truncates application tables before loading
> sample data. Run it only once on a new, disposable development database.
> Do not run it against a database containing accounts or other data you want
> to keep. For an existing seeded database, skip this command.

The seed script creates test accounts for each role. Development-only login
credentials are listed later in this README.

The backend runs at `http://localhost:3000`. During local development, Vite
runs the frontend at `http://localhost:5173` and proxies API requests to the
backend.

### Run the application

Start the API and frontend in separate PowerShell terminals from the project
root:

```powershell
# Terminal 1: API
cd backend
npm run dev
```

```powershell
# Terminal 2: frontend (open a second terminal at the project root)
cd frontend
npm run dev
```

Check that the API is running, then open the frontend:

```powershell
Invoke-RestMethod http://localhost:3000/api/health
```

The health response should report `status: ok`. Visit
`http://localhost:5173` in your browser. Keep PostgreSQL and both terminals
running while using the app.

### Run checks

Run these from the project root when you want to verify a local change:

```powershell
cd backend
npm run build
npm test
cd ..\frontend
npm run lint
npm run build
```

Backend tests need a local, seeded development/test database configured in
`backend\.env`. Do not point tests or the destructive seed command at a
database containing data you need to preserve.

### Free Vercel + Neon deployment

This deployment uses two Vercel projects from this repository: an Express API
with the project root set to `backend`, and a Vite frontend with the project
root set to `frontend`. The frontend rewrite in `frontend/vercel.json` sends
`/api` requests to the API project. The example domains below are the
recommended Vercel project names; if you choose different names, update the
rewrite destination and environment variables to match the domains Vercel
assigns.

Vercel Hobby and Neon Free have usage limits and may scale down when idle, so
they do not guarantee uninterrupted 24/7 availability. Check the current
[Vercel Hobby limits](https://vercel.com/docs/plans/hobby) and
[Neon Free quotas](https://neon.com/faqs/free-plan-limits-and-quotas).

#### 1. Create and initialize the Neon database safely

Create a Neon project and copy its pooled PostgreSQL connection string. Keep
the connection string private. In your local, uncommitted `backend\.env`, set
`DATABASE_URL` to that connection string. Do not use the development seed
command on a public database: it truncates tables and creates accounts with
publicly documented development passwords.

```env
DATABASE_URL=your-Neon-pooled-connection-string
```

Apply the schema without inserting development accounts or deleting data:

```powershell
cd backend
npm run build
npm run db:migrate
```

`db:migrate` applies `backend/sql/schema.sql` and does not truncate application
tables. The expanded `npm run db:seed-demo` fixtures are intentionally
restricted to local databases and cannot be loaded into Neon. After the
migration succeeds, remove `DATABASE_URL` from your local `.env`; keep the
production connection string only in Vercel's environment settings.

#### 2. Deploy the API

In Vercel, import this GitHub repository as a new project:

- Project name: `bookhaven-api-raksj12`
- Root Directory: `backend`
- Framework: let Vercel detect Express

Set these Environment Variables for Production:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon pooled PostgreSQL connection string |
| `AUTH_SECRET` | A new, long random secret; do not reuse a development value |
| `FRONTEND_URL` | `https://bookhaven-web-raksj12.vercel.app` |

Generate an authentication secret locally and paste its output directly into
Vercel's Environment Variables; never add the generated value to source
control:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
```

Deploy the API and verify
`https://bookhaven-api-raksj12.vercel.app/api/health` reports `status: ok`.
If Vercel assigns a different API domain, use that domain in the frontend
rewrite below.

#### 3. Deploy the frontend

Import the same GitHub repository again as a second Vercel project:

- Project name: `bookhaven-web-raksj12`
- Root Directory: `frontend`
- Framework Preset: Vite
- Build command: `npm run build`
- Output directory: `dist`

The committed `frontend/vercel.json` rewrites `/api/...` to the example API
domain. If your API project received a different domain, update the
`destination` in that file to `https://YOUR-API-DOMAIN/api/:path*`, then
commit and push the change. Set the API project's `FRONTEND_URL` to the
frontend's exact production URL and redeploy the API.

Both Vercel projects can deploy automatically from `main` after connecting
them to GitHub. Do not put database URLs or authentication secrets in
`vercel.json`, source code, or GitHub.

#### 4. Create your production administrator

The public deployment must not use the README's seeded development accounts.
After both projects are deployed, register a new account through the hosted
site using an email and strong password you control. In the Neon SQL Editor,
promote that registered account to administrator:

```sql
UPDATE users
SET role = 'admin', status = 'approved', updated_at = NOW()
WHERE email = LOWER('YOUR-ADMIN-EMAIL')
RETURNING id, email, role, status;
```

Confirm exactly one row is returned, then sign out and sign back in to receive
an administrator session. Use the admin account to approve a seller account
registered through the site. Add demo listings, cover images, and buyer
activity through the hosted application.

#### 5. Test the hosted application

Run these commands in PowerShell, replacing the URLs if Vercel assigned
different domains:

```powershell
$apiUrl = "https://bookhaven-api-raksj12.vercel.app"
$webUrl = "https://bookhaven-web-raksj12.vercel.app"

Invoke-RestMethod "$apiUrl/api/health"
Invoke-RestMethod "$webUrl/api/health"
```

Both responses should report `status: ok`; the second also verifies the
frontend-to-API rewrite. Then open `$webUrl` in a browser, sign in with your
new administrator account, and verify registration, listing approval, image
upload, buyer comparison, and checkout. Create any demo seller, listing,
order, or refund records through the hosted application.

## Classroom demo setup

The demo data command adds reusable sample accounts, listings, purchases, and
refund examples to a locally seeded BookHaven database. It is idempotent and
does not delete existing records. It refuses to run with `DATABASE_URL`, a
non-local `DB_HOST`, or `NODE_ENV=production`.

> **Warning:** `npm run db:seed` is destructive: it truncates application
> tables. Run it only on a fresh, disposable local demo database. If the
> database already has the seeded admin, buyer, and seller, skip that command
> and run `db:seed-demo` only.

In PowerShell, from the project root:

```powershell
cd backend
npm run db:seed
$env:DEMO_ACCOUNT_PASSWORD = "Choose-a-demo-only-password-2026"
npm run db:seed-demo
```

Set `DEMO_ACCOUNT_PASSWORD` to a demo-only password with at least 12 characters.
The demo seeder adds nine sellers with approved listings and three buyers with
purchase history. Together with the original seed accounts, this provides ten
sellers and four buyers. The original seeded buyer has example orders in each
refund status (`none`, `requested`, `approved`, `rejected`, and `completed`);
the original seller has sales and refund history. Running the command again
refreshes these fixtures without duplicating them.
The `approved` refund status is included as a fixture because the normal review
action immediately processes an approval into `completed`.

The seed accounts remain `admin@bookhaven.test` / `admin123`,
`seller@bookhaven.test` / `seller123`, and `buyer@bookhaven.test` / `buyer123`.
Demo sellers use `demo-seller-01@bookhaven.test` through
`demo-seller-09@bookhaven.test`; extra demo buyers use
`demo-buyer-02@bookhaven.test` through `demo-buyer-04@bookhaven.test`. These
demo accounts all use the password supplied in `DEMO_ACCOUNT_PASSWORD`.

The checkout uses a simulated payment form and does not charge a real card.
For example, use card number `4242 4242 4242 4242`, a future expiry such as
`12/30`, and CVV `123`.

### Start the app

Keep the backend and frontend running in separate PowerShell terminals:

```powershell
# Terminal 1
cd backend
npm run dev
```

```powershell
# Terminal 2
cd frontend
npm run dev
```

Check `http://localhost:3000/api/health` for a healthy API, then open
`http://localhost:5173`. Keep the PostgreSQL service running throughout the
demo.

### Follow the demo script

1. Register a new seller at `/register`.
2. Sign in as `admin@bookhaven.test`, approve the new seller, and show the
   moderation and admin views.
3. Sign in as the newly approved seller and create a listing.
   Use a valid ISBN, a price above zero, and stock above zero; the listing
   starts in the pending moderation queue.
4. Sign in as admin again and approve that listing. New listings are pending
   moderation and cannot be purchased until approved.
5. Sign in as `buyer@bookhaven.test`, show order history and the preloaded
   refund examples, purchase the new listing, and submit a refund for that
   purchase.
6. Sign in as the new seller to show the order, fulfillment tools, earnings,
   inbox, and pending refund. Approving or rejecting the refund demonstrates
   the seller decision workflow.
7. Sign in as admin to show the resulting activity, notifications, and
   administrative views.

The new live seller becomes an eleventh seller after the preloaded ten, which
still meets the demo minimum. Use only these local demo accounts and records;
do not run the destructive seed command against production or shared data.

Development accounts:

| Role | Email | Password |
|---|---|---|
| Buyer | `buyer@bookhaven.test` | `buyer123` |
| Seller | `seller@bookhaven.test` | `seller123` |
| Admin | `admin@bookhaven.test` | `admin123` |

Validation commands:

```powershell
cd backend
npm run build
npm test
npm run test:postman       # requires Newman: npm install -g newman
npm run test:e2e           # requires Playwright setup

cd ..\frontend
npm run build
npm run lint
```

### Continuous Integration

GitHub Actions runs the CI workflow in [`.github/workflows/ci.yml`](.github/workflows/ci.yml):

- Backend pushes and pull requests start a PostgreSQL 16 test database, apply the database schema, seed test data, run the Node test suite, and build the TypeScript backend.
- Frontend pushes and pull requests install dependencies, run ESLint, and build the Vite application.
- JUnit test output is saved as `test-results.xml` and uploaded as the `backend-test-results` workflow artifact, including when tests fail.
- The workflow runs for every push and for pull requests targeting `main`, `staging`, or `testing`.

### Sprint 5 warehouse integration

Each seller can configure a private warehouse endpoint from the Seller Workspace:

- `PUT /api/seller/warehouse/config` creates or updates the seller's HTTPS endpoint, signing secret, and enabled state.
- `GET /api/seller/warehouse/config` returns only the authenticated seller's configuration.
- `POST /api/seller/warehouse/test` sends a signed test event.
- Fulfillment changes send `order_item.fulfillment_changed` events to that seller's endpoint.

Warehouse payloads include an event ID and creation timestamp. Requests use `X-BookHaven-Event` and
`X-BookHaven-Signature: sha256=<hex-hmac>` headers. Verify the HMAC using the raw JSON request body
and the seller's private signing secret. HTTP endpoints are accepted only for localhost; production
integrations must use HTTPS. Delivery resolves and pins the destination IP, rejects non-public
addresses and redirects, and times out after five seconds.

API mutation requests reject malformed JSON, arrays, and invalid required fields before database work.

Security-focused integration tests verify malformed and invalid input rejection,
seller-only access, per-seller configuration isolation, secret redaction, signed
delivery, and non-success handling when the warehouse endpoint fails.

### Connection troubleshooting

**`psql is not recognized`**

Use the full path:

```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" --version
```

Replace `18` if a different PostgreSQL version is installed.

**`password authentication failed for user "postgres"`**

Update `DB_PASSWORD` in `backend\.env` to the password selected when
PostgreSQL was installed. The value in `.env.example` is only a placeholder.

**`database "bookhaven" does not exist`**

Run the database creation command from the setup section, then apply
`backend\sql\schema.sql` and run `npm run db:seed` from `backend`.

**`ECONNREFUSED 127.0.0.1:5432`**

Start the PostgreSQL Windows service and retry the schema or seed command.
PostgreSQL must be listening on port `5432`, unless `DB_PORT` in
`backend\.env` has been changed.

**The API health check works but login or books fail**

The API is running, but the database connection or seed data is not ready.
Check `backend\.env`, run `npm run db:seed` from `backend`, and use one of the
seeded accounts listed below.

Testing and traceability deliverables are in [docs/](./docs/):

- [TestPlan.md](./docs/TestPlan.md)
- [TestCases.md](./docs/TestCases.md)
- [RTM.md](./docs/RTM.md) and [RTM.csv](./docs/RTM.csv)
- [SRS_Update.md](./docs/SRS_Update.md)

### Seeded development accounts

| Role | Email | Password |
|---|---|---|
| Admin | `admin@bookhaven.test` | `admin123` |
| Buyer | `buyer@bookhaven.test` | `buyer123` |
| Seller | `seller@bookhaven.test` | `seller123` |

### Authentication API

- `POST /api/auth/register` registers a buyer or seller as `pending`.
- `POST /api/auth/login` returns an eight-hour signed Bearer token for approved accounts.
- `POST /api/auth/logout` is the authenticated logout boundary; clients discard the token.
- `GET /api/auth/me` returns the authenticated user.
- `/api/buyer/account`, `/api/seller/account`, and `/api/admin/account` demonstrate server-side role guards.
- Unknown routes return a JSON 404 response.

Send the login token on protected requests as `Authorization: Bearer <token>`.

## Project Structure

Planned layout as the codebase is built out:

```
Software-Engineering-Project/
├── SRS_Latex__version_1 (1).pdf   # Historical Software Requirements Specification
├── frontend/                     # React + Vite web client
│   └── src/
├── backend/                      # Node.js + Express backend
│   ├── src/                      # API, authentication, database, and seed code
│   └── sql/schema.sql            # PostgreSQL table definitions
├── backend/.env.example           # template for local environment variables
├── .gitignore
└── README.md
```

## Nonfunctional Requirements

Key commitments from SRS Chapter 4 that apply from Sprint 1 onward:

**Performance**
- Search/browse results return within 2 seconds under normal load
- Checkout completes within 5 seconds (excluding external payment-gateway latency)
- Admin review queue loads within 2 seconds regardless of pending-listing volume (paginated if needed)

**Safety**
- An order is never marked "Paid" unless the payment gateway has confirmed a successful charge
- Stock is never decremented, and a buyer is never notified of a successful purchase, unless payment actually succeeded
- Admin actions (approve, reject, refund) can't be applied twice to the same listing/order via duplicate requests

**Security**
- Passwords stored using a salted cryptographic hash — never in plain text
- All client-server traffic (login credentials, payment data) encrypted via HTTPS/TLS
- No raw payment card numbers stored — tokenized references from the payment gateway only, per PCI-DSS
- Role-based access control enforced server-side, not just hidden in the UI
- Administrative actions logged with a timestamp and the acting admin's identity

**Quality Attributes**
- **Availability:** ≥99% uptime, excluding scheduled maintenance
- **Dependability:** identical actions produce identical results regardless of who performs them or how many times, under identical conditions
- **Usability:** a first-time buyer can search and add to cart, and a first-time seller can create a listing, using only on-screen labels — no external instructions
- **Maintainability:** adding a new listing field should only require touching a small, well-defined set of files
- **Flexibility:** the data model should support adding new payment gateways or book metadata fields later without a redesign

## Requirements Traceability

Every functional requirement in the SRS (REQ-1 through REQ-57) traces back to at least one of the 13 user stories in Appendix A, covering Buyer, Seller, and Administrator perspectives. This keeps every line of the spec grounded in an actual elicited need rather than an assumption — see the SRS document for the full mapping.

## Roadmap

- [x] Sprint 1: Account management, listing management, review/approval workflow
- [x] Sprint 2: Search & browse, shopping cart & checkout flow
- [x] Sprint 3 foundation: PostgreSQL schema, authentication/authorization, 404 page, and data population script
- [x] Sprint 4 MVP: Order fulfillment, returns/refunds, and admin oversight
- [ ] Later release: Third-party payment gateway and full browser/API automation execution

## Documentation

- [`SRS_Latex__version_1 (1).pdf`](./SRS_Latex__version_1%20(1).pdf) — historical Software Requirements Specification, v1.0
- [`docs/SRS_Update.md`](./docs/SRS_Update.md) — authoritative Sprint 4 scope revision and deferred requirements

## License / Course Notice

This project is developed for course evaluation purposes as part of CSE 4214. All design decisions reflected in the linked SRS and this codebase are the original work of Team BookHaven.