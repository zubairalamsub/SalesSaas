# SalesSaas

Multi-tenant Sales & Inventory SaaS platform. ASP.NET Core 9 API, PostgreSQL 16 (with RLS), Angular 18 SPA, Redis.

Design docs live in `docs/`:
- `saas-sales-inventory-design.md` — full platform design
- `saas-rbac-settings-menu-design.md` — dynamic RBAC, settings, menu
- `saas-barcode-design.md` — barcode generation & scanning
- `saas-testing-design.md` — testing strategy

## Solution layout

```
src/
  SalesSaas.Domain/          pure domain model
  SalesSaas.Application/     abstractions (ITenantContext, IPermissionChecker, ISettingsService, …)
  SalesSaas.Infrastructure/  EF Core, Redis, Argon2, JWT, ZXing.Net, settings, audit
  SalesSaas.Api/             ASP.NET Core Web API, controllers, middleware, seeders
  SalesSaas.Web/             Angular 18 SPA (standalone components, signals)
tests/
  SalesSaas.Domain.Tests/    xUnit + FluentAssertions — 26 unit tests (passing)
  SalesSaas.Application.Tests/
  SalesSaas.Api.IntegrationTests/
db/
  001_enable_rls.sql         enables FORCE ROW LEVEL SECURITY on every tenant-owned table
docs/                        design docs
```

## Prerequisites

- Docker Desktop with the Linux engine enabled (preferred), OR
- .NET SDK 9.0+, Node.js 20+/npm 10+, PostgreSQL 16, Redis 7 for local dev

## Run everything with Docker Compose (recommended)

```bash
docker compose up --build -d

# wait ~15s for the API to finish seeding, then open:
#   http://localhost:4200     Angular app (nginx → api via /api/*)
#   http://localhost:5000     API directly
#   http://localhost:5000/swagger  Swagger UI
#   http://localhost:5000/health/live  health probe
```

Containers started:

| Service  | Image                 | Port                |
|----------|-----------------------|---------------------|
| postgres | `postgres:16-alpine`  | `localhost:5432`    |
| redis    | `redis:7-alpine`      | `localhost:6379`    |
| api      | built from source     | `localhost:5000`    |
| web      | nginx + Angular build | `localhost:4200`    |

Optional — harden with PostgreSQL Row-Level Security after first boot:

```bash
docker exec -i salessaas-postgres psql -U postgres -d salessaas < db/001_enable_rls.sql
```

Tear down:

```bash
docker compose down            # stop, keep data
docker compose down -v         # stop and delete pgdata volume
```

## Fill the demo with sample data

After the stack is up, run the seeder script to register a demo tenant and populate it with products, customers, suppliers, warehouses, stock and sample orders:

```bash
node scripts/seed-demo.mjs
```

**Demo credentials**

| Field    | Value               |
|----------|---------------------|
| URL      | http://localhost:4200 |
| Email    | `owner@acme.test`   |
| Password | `Demo1234!`         |
| Tenant   | `acme`              |

What gets seeded:
- 3 units of measure (EA, CTN, KG)
- 2 warehouses (MAIN, WEST)
- 1 supplier (Global Supplies Inc.)
- 8 products with primary barcodes (EAN-13, UPC-A, Code 128)
- 5 customers (pre-populated profiles)
- 8 stock levels in MAIN warehouse
- 1 umbrella purchase order
- 4 sample sales orders (mix of statuses and discounts)

The script is idempotent: running it twice does not duplicate rows. To start fresh, `docker compose down -v` then re-run.

## Run locally (without Docker)

```bash
dotnet build
dotnet run --project src/SalesSaas.Api          # http://localhost:5000

# in a second terminal
cd src/SalesSaas.Web
npm install
npm start                                        # http://localhost:4200 (proxies /api → :5000)
```

## Implemented modules

| Module | Backend | Frontend |
|---|---|---|
| Tenant + Plan + Subscription | ✅ | register-tenant flow |
| Identity (User, JWT, Argon2, refresh tokens) | ✅ | login + register |
| RBAC (Permission, Role, RolePermission, TenantUserRole, TenantUserScope) | ✅ + `[HasPermission]` | `*hasPermission` directive + guard |
| Dynamic menu (MenuItem, TenantMenuOverride, `/me/menu`) | ✅ | dynamic sidebar |
| Settings framework (System/Tenant/User scopes, Redis cache) | ✅ | Settings admin UI |
| Catalog (Product, Variant, Category, Brand, UoM, PriceList) | ✅ | Products list |
| Barcode (ProductBarcode, ScanEntity, LabelTemplate, render, scan/resolve) | ✅ | — |
| Inventory (Warehouse, StockLevel, StockMovement, StockReservation, Batch) | ✅ + `pg_advisory_xact_lock` | Stock view |
| Sales (Customer, SalesOrder, Invoice, Payment, idempotency keys) | ✅ | Orders / customers |
| Procurement (Supplier, PO, GRN, three-way match) | ✅ | — |
| Audit log | ✅ | — |

## Key backend features

- **Multi-tenancy**: `ITenantContext` resolved from JWT claim → `X-Tenant-Id` header → subdomain. A `DbConnectionInterceptor` calls `SELECT set_config('app.tenant_id', …)` on every connection so PostgreSQL RLS policies can isolate rows.
- **EF Core**: snake_case naming, `xmin` concurrency token on every entity, tenant query filters via `HasQueryFilter`, `jsonb` for flexible columns.
- **Auth**: Argon2id password hashing, JWT access (15 min) + refresh (30 day) with hash-at-rest, `perm_hash` claim in token so menu cache invalidates on role change.
- **RBAC**: permission codes are seeded from code; roles are editable data. `IPermissionChecker` reads per-request snapshot stored in Redis.
- **Settings**: per-definition declared scopes, resolution walks User → Tenant → System → default. Pub/sub invalidation.
- **Idempotency**: header-based `Idempotency-Key` on POST /sales-orders and /invoices/{id}/payments.
- **Stock reservation**: `BEGIN; SET LOCAL app.tenant_id; SELECT pg_advisory_xact_lock; UPDATE; COMMIT` per (warehouse, variant) — prevents oversell under concurrency.
- **Barcode**: ZXing.Net renderer with hand-rolled PNG encoder (no SkiaSharp dependency), SVG output, Redis 24h cache, EAN-13 / UPC-A check-digit validation.

## Key frontend features

- **Standalone components** using Angular Signals.
- **Lazy-loaded routes** gated by `permissionGuard` + `*hasPermission` directive.
- **HID scanner detection** via keyboard-wedge timing heuristic in `ScanService`.
- **Dynamic menu** rendered from `/api/v1/me/menu`, filtered by server-side permission checks.

## Tests

```bash
dotnet test
# ✅ 26 / 26 passing
```

Covers: `StockLevel` (moving average cost, reserve/issue/adjust, concurrency-prone paths), EAN-13 / UPC-A check-digit, invoice totals and payment invariants, sales order state machine, three-way match evaluation, money arithmetic.

## What's intentionally not yet built

These are scaffolded in domain/design but not yet wired into the UI or wired deeply:
- Stripe/PSP billing integration
- Hangfire background jobs (dunning, low-stock scan, webhook retries)
- SSO / SAML, MFA TOTP enrolment UI
- QuestPDF-based sheet label PDF output
- Printer relay agent
- E-commerce / accounting integration adapters
- Nightly ETL to reporting schema
- Cypress/Playwright E2E suite, Testcontainers integration tests, mutation testing

The scaffolding (interfaces, DI, data model) is in place for each of those — they're follow-on work per the roadmap in `docs/saas-sales-inventory-design.md` §18.
