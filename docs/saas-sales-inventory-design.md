# SaaS Sales & Inventory Platform — Requirements & System Design

**Document status:** Draft v1.0
**Scope:** Multi-tenant cloud SaaS for SMB to mid-market retailers, wholesalers, and distributors.
**Target stack:** ASP.NET Core 8 (C#), PostgreSQL 16, Angular, Redis, Hangfire, Azure hosting (Azure Database for PostgreSQL — Flexible Server).

---

## 1. Executive Summary

A multi-tenant SaaS product that lets businesses manage their product catalog, inventory across multiple warehouses, procurement from suppliers, and sales to customers, with built-in reporting, invoicing, and payments. Each tenant (business) operates in isolation from other tenants while sharing the underlying infrastructure.

The platform is sold on a subscription basis with tiered plans (Starter, Growth, Enterprise) differentiated by feature access, user seats, transaction volume, and warehouse count.

---

## 2. Business Context & Goals

### 2.1 Problem statement

SMBs running sales and inventory operations typically juggle spreadsheets, accounting software, and manual stock counts. This leads to stockouts, overstocking, pricing errors, lost sales, inaccurate financial reporting, and poor decision-making due to lack of real-time visibility.

### 2.2 Business goals

- Offer a single source of truth for stock, sales, and purchases.
- Reduce time-to-value: a new tenant should be transacting within 30 minutes of signup.
- Achieve gross margin >70% at steady state by controlling per-tenant infrastructure cost.
- Maintain 99.9% availability SLA for paid tiers.

### 2.3 Success metrics (product KPIs)

- Activation rate: % of signups creating their first sales order within 7 days.
- MRR growth, net revenue retention, gross churn.
- P95 API latency under 400ms for core read endpoints.
- Inventory accuracy rate (per tenant, measured against cycle counts).

---

## 3. Stakeholders

| Stakeholder | Interest |
|---|---|
| Business Owner (tenant admin) | Profitability, visibility, cost control |
| Sales Staff | Fast order entry, customer lookup, price checks |
| Warehouse Staff | Accurate stock, quick receive/pick/put-away flows |
| Purchasing Manager | Reorder alerts, supplier management, lead time tracking |
| Accountant | Accurate invoices, tax compliance, GL exports |
| Platform Admin (us) | Tenant health, billing, support, abuse monitoring |

---

## 4. User Personas

**Priya — Store Owner (Tenant Admin).** Runs a 3-branch apparel chain. Non-technical. Needs simple dashboards, clear reorder alerts, and exportable reports for her accountant.

**Rahim — Sales Associate.** Works the counter. Needs sub-second product search by name or barcode, quick invoicing, and the ability to take partial payments.

**Meena — Warehouse Supervisor.** Manages stock across two warehouses. Does cycle counts weekly, receives goods daily. Needs mobile-friendly flows and offline tolerance for poor Wi-Fi zones.

**Arman — Procurement Lead.** Raises purchase orders, tracks supplier performance, and reconciles goods received notes (GRN) against invoices.

**Nadia — Platform Support Engineer.** Handles tenant issues. Needs impersonation (with audit), tenant-level feature flags, and a read-only tenant data view.

---

## 5. Functional Requirements

Organized by module. Each module is an independent bounded context.

### 5.1 Tenant, Subscription & Billing

- Self-service tenant signup with email verification and subdomain assignment (`tenant.app.example.com`).
- Subscription plans with monthly/annual billing, trial periods, and proration on upgrades.
- Usage metering: active users, stored SKUs, monthly transactions, storage.
- Plan enforcement at the API layer (hard limits on Starter, soft limits with overage on Enterprise).
- Stripe or local PSP integration for card-on-file, dunning, invoicing.
- Tenant suspension and data retention policy on cancellation (30-day grace, then hard delete after 90).

### 5.2 Identity, Users & Access Control

- Email/password + optional SSO (Google, Microsoft, SAML for Enterprise).
- MFA via TOTP, mandatory for Admin role.
- Role-based access control with default roles (Admin, Manager, Sales, Warehouse, Accountant, Viewer).
- Fine-grained permissions on sensitive actions (void invoice, adjust stock, change cost price).
- User invitation flow with time-boxed tokens.
- Session management, forced logout, device listing.
- Full audit log of sensitive actions (who, what, when, before/after values).

### 5.3 Product Catalog

- Products with SKU, name, description, category, brand, tags, and multiple images.
- Product variants (size, color) with per-variant SKU, price, and stock.
- Unit of Measure (UoM) conversions (e.g., carton = 12 pieces).
- Barcode/UPC/EAN fields with multi-barcode per product.
- Cost price and selling price, with history tracking.
- Bill of Materials (BOM) for light assembly/kitting use cases.
- Bulk import from CSV/Excel with row-level validation errors.
- Product search with full-text, tag, category, and barcode scan.

### 5.4 Inventory Management

- Multi-warehouse and multi-location support (warehouse → zone → bin).
- Real-time stock ledger (every movement is an append-only record).
- Stock movements: receipt, issue, transfer, adjustment, return, reservation.
- Reservations against confirmed but unfulfilled sales orders (ATP = on-hand − reserved).
- Reorder points with automatic purchase suggestion generation.
- Batch/lot and serial number tracking for regulated goods.
- Expiry date tracking with FEFO (First-Expired-First-Out) picking.
- Cycle count and physical count workflows with variance reporting.
- Stock valuation methods: FIFO, Weighted Average (configurable per tenant).

### 5.5 Procurement

- Supplier master with contacts, payment terms, lead times, price lists.
- Purchase Requisition → Purchase Order → Goods Received Note → Supplier Invoice → Payment.
- Partial receipts against a single PO.
- Three-way match (PO ↔ GRN ↔ Invoice) with tolerance thresholds.
- Landed cost allocation (freight, duties distributed across line items).
- Supplier performance: on-time delivery, quality rejection rate.

### 5.6 Sales

- Customer master with contacts, credit limit, payment terms, price tier.
- Quote → Sales Order → Delivery Note → Invoice → Payment.
- Point-of-Sale (POS) mode for counter sales with barcode scanning and cash drawer.
- Online order intake via public API or storefront integration (Shopify, WooCommerce).
- Backorders and partial shipments.
- Returns (RMA) with restocking fees and refund handling.
- Credit notes, debit notes, and adjustment invoices.
- Commission calculation per salesperson.

### 5.7 Pricing, Discounts & Taxes

- Per-tenant base currency with multi-currency support for customers/suppliers.
- Price lists: per customer, customer group, or region.
- Tiered pricing by quantity break.
- Promotions: percentage, fixed amount, BOGO, category-wide.
- Tax configuration: VAT, GST, sales tax; tax-inclusive vs exclusive; reverse charge.
- Tax rate history (record which rate was applied at transaction time, not the current rate).

### 5.8 Payments & Receivables

- Multiple payment methods per invoice (split tenders).
- Payment gateway integration (Stripe, local gateways for the target region).
- Customer statements, aging buckets (0–30, 31–60, 61–90, 90+).
- Dunning workflows: automated reminder emails at configurable intervals.
- Refunds linked back to original payment and invoice.

### 5.9 Reporting & Analytics

- Pre-built dashboards: sales overview, inventory health, cash position, top products, top customers.
- Drillable reports (click-through from summary to transaction detail).
- Scheduled report emails (daily/weekly/monthly to specified recipients).
- CSV, Excel, PDF exports.
- Custom report builder (Enterprise tier) with saved views.

### 5.10 Integrations

- Accounting: QuickBooks, Xero, Zoho Books, Tally (export/sync).
- E-commerce: Shopify, WooCommerce (inventory sync, order pull).
- Shipping: carrier APIs for label generation and tracking.
- Barcode printers and receipt printers (ESC/POS).
- Webhook system so tenants can push events to their own systems.
- Public REST API with per-tenant API keys and rate limits.

### 5.11 Notifications

- In-app notifications, email, optional SMS and mobile push.
- Events: low stock, expiring products, overdue invoices, PO delays, failed payments.
- User-configurable preferences per event type.

### 5.12 Audit & Compliance

- Immutable audit log for all financial and inventory mutations.
- Time-zone-aware timestamps, stored as UTC.
- Data export on tenant request (GDPR-style portability).
- Right to erasure workflow with safeguards for financial records (which are retained per jurisdiction).

---

## 6. Non-Functional Requirements

| Category | Requirement |
|---|---|
| Availability | 99.9% monthly for paid tiers; 99.5% for trial/free |
| Performance | P95 < 400ms on core reads; P95 < 800ms on writes at 100 RPS per tenant |
| Scalability | Horizontal scale on stateless API tier; DB partitioning by tenant on growth |
| Consistency | Strong consistency on stock and financial writes; eventual consistency acceptable for dashboards |
| Data durability | Point-in-time restore within 35 days; daily cross-region backup |
| Security | OWASP ASVS Level 2; encryption at rest and in transit; secrets in Key Vault |
| Compliance | PCI-DSS SAQ-A (hosted payment pages); GDPR-ready data handling; SOC 2 Type II target |
| Localization | i18n on UI; locale-aware dates, numbers, currencies; RTL layout support |
| Accessibility | WCAG 2.1 AA on web UI |
| Observability | Structured logs, distributed tracing, metrics dashboards, per-tenant SLIs |
| Backup/DR | RPO ≤ 15 minutes, RTO ≤ 4 hours |

---

## 7. Constraints & Assumptions

- Primary hosting: Azure (App Service + Azure Database for PostgreSQL Flexible Server + Azure Cache for Redis + Blob Storage + Service Bus).
- Base currency for billing: USD; tenants choose their operating currency independently.
- Tenants are legal entities; a single user may belong to multiple tenants (tenant switcher required).
- All timestamps persisted in UTC; UI renders in user's configured timezone.
- Payment gateway choice is region-dependent; abstracted behind a provider interface.

---

## 8. High-Level Architecture

```
                   ┌───────────────┐
                   │   Web / PWA   │ ─── Angular SPA, served by CDN
                   └───────┬───────┘
                           │ HTTPS + JWT
                           ▼
                 ┌──────────────────┐
                 │   API Gateway    │ ─── YARP or Ocelot; per-tenant rate limits
                 │  (routing, auth) │
                 └────────┬─────────┘
                          │
         ┌────────────────┼───────────────────────┐
         ▼                ▼                       ▼
  ┌──────────┐    ┌──────────────┐        ┌───────────────┐
  │ Identity │    │ Core Domain  │        │ Billing / Ops │
  │ Service  │    │   Services   │        │   Services    │
  └────┬─────┘    └──────┬───────┘        └──────┬────────┘
       │                 │                       │
       ▼                 ▼                       ▼
  ┌──────────┐    ┌──────────────────────────────────┐
  │ AuthN DB │    │   Tenant Data (PostgreSQL)       │
  └──────────┘    │   RLS policies by tenant_id      │
                  └─────────────┬────────────────────┘
                                │
         ┌──────────────────────┼───────────────────┐
         ▼                      ▼                   ▼
  ┌────────────┐         ┌─────────────┐     ┌─────────────┐
  │ Redis      │         │  Hangfire   │     │ Service Bus │
  │ cache/     │         │ background  │     │ event bus   │
  │ pub-sub    │         │   jobs      │     │             │
  └────────────┘         └─────────────┘     └─────────────┘

         ┌─────────────────────────────────────────────┐
         │  Cross-cutting: Serilog → Seq/App Insights, │
         │  OpenTelemetry traces, Azure Key Vault      │
         └─────────────────────────────────────────────┘
```

### 8.1 Service decomposition

Start as a modular monolith, not microservices. Keep bounded contexts as separate projects/assemblies in one solution. Split into services only when scaling or team boundaries demand it.

Suggested modules:

- `Identity` — users, tenants, roles, API keys, sessions.
- `Catalog` — products, variants, categories, pricing.
- `Inventory` — stock ledger, warehouses, movements, reservations.
- `Procurement` — suppliers, POs, GRNs.
- `Sales` — customers, orders, invoices, POS.
- `Billing` — subscription, usage metering, dunning.
- `Reporting` — read models and report generation.
- `Notifications` — email, SMS, in-app, webhooks.
- `Integrations` — external systems adapters.

Each module exposes its own API surface and owns its tables. Cross-module data access happens via internal module APIs, not direct DB reads — this keeps the future split clean.

---

## 9. Multi-Tenancy Strategy

Three options, chosen by tier:

| Tier | Isolation | Pros | Cons |
|---|---|---|---|
| Starter/Growth | Shared DB, shared schema, `tenant_id` column on every tenant-owned table, PostgreSQL Row-Level Security policies | Lowest cost, easiest to operate | Noisy-neighbor risk, blast radius of bug is all tenants |
| Enterprise | Schema-per-tenant or database-per-tenant on the same PostgreSQL cluster | Strong isolation, per-tenant backup/restore, custom retention | Higher management overhead, more connection pools |
| Regulated/VIP | Dedicated instance (app + DB) | Maximum isolation, regional residency | Expensive, slower to provision |

**Tenant resolution:** from subdomain or `X-Tenant-Id` header. Middleware sets an `ITenantContext` scoped service; every EF Core query filter reads from it. Never trust tenant id from the request body.

**Row-Level Security (PostgreSQL):** enforce at DB layer as a defense-in-depth measure so a buggy query cannot leak cross-tenant data.

```sql
-- Enable RLS and add the policy on every tenant-owned table
ALTER TABLE product ENABLE ROW LEVEL SECURITY;
ALTER TABLE product FORCE  ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON product
    USING       (tenant_id = current_setting('app.tenant_id', true)::uuid)
    WITH CHECK  (tenant_id = current_setting('app.tenant_id', true)::uuid);

-- Application role that cannot bypass RLS (unlike the owner/superuser)
CREATE ROLE app_user NOBYPASSRLS;
GRANT SELECT, INSERT, UPDATE, DELETE ON product TO app_user;
```

The app sets the tenant id on every checked-out connection right after opening it:

```sql
SET LOCAL app.tenant_id = '3f29a7d4-…';
```

`SET LOCAL` scopes to the current transaction so a connection returned to the pool never leaks context.

---

## 10. Data Model (Core Entities)

Abbreviated. Every tenant-owned table has `tenant_id`, `created_at`, `created_by`, `updated_at`, `updated_by`, and is tracked for concurrency via PostgreSQL's `xmin` system column (Npgsql maps it as the EF Core concurrency token with no schema cost). Soft-delete is `deleted_at` where appropriate. C# entity names are PascalCase; the database uses `snake_case` throughout, mapped via `EFCore.NamingConventions.UseSnakeCaseNamingConvention()`.

### 10.1 Catalog

- **Product** (Id, TenantId, Sku, Name, CategoryId, BrandId, BaseUomId, IsVariantParent, TrackSerial, TrackBatch, TrackExpiry, Status)
- **ProductVariant** (Id, ProductId, Sku, Barcode, AttributeValues JSON, CostPrice, SellingPrice)
- **Category** (Id, TenantId, ParentId, Name, Path)
- **PriceList** (Id, TenantId, Name, CurrencyCode, ValidFrom, ValidTo)
- **PriceListItem** (Id, PriceListId, ProductVariantId, Price, MinQty)
- **UnitOfMeasure** (Id, TenantId, Code, Name)
- **UomConversion** (Id, FromUomId, ToUomId, Factor)

### 10.2 Inventory

- **Warehouse** (Id, TenantId, Code, Name, AddressId)
- **StockLevel** (Id, TenantId, WarehouseId, ProductVariantId, OnHandQty, ReservedQty, AvailableQty computed) — one row per (warehouse, variant)
- **StockMovement** (Id, TenantId, WarehouseId, ProductVariantId, MovementType, Qty, UnitCost, ReferenceType, ReferenceId, BatchNo, SerialNo, ExpiryDate, OccurredAt) — append-only ledger
- **StockReservation** (Id, TenantId, WarehouseId, ProductVariantId, Qty, SalesOrderLineId, Status, ExpiresAt)
- **Batch** (Id, TenantId, ProductVariantId, BatchNo, ManufactureDate, ExpiryDate)

`StockLevel` is the projection; `StockMovement` is the source of truth. Rebuild the projection from movements at any time.

### 10.3 Sales

- **Customer** (Id, TenantId, Code, Name, PriceListId, CreditLimit, PaymentTermDays)
- **SalesOrder** (Id, TenantId, OrderNo, CustomerId, OrderDate, Status, CurrencyCode, TotalAmount)
- **SalesOrderLine** (Id, SalesOrderId, ProductVariantId, Qty, UnitPrice, DiscountPct, TaxAmount, LineTotal)
- **Invoice** (Id, TenantId, InvoiceNo, CustomerId, SalesOrderId, InvoiceDate, DueDate, Status, TotalAmount, AmountPaid)
- **Payment** (Id, TenantId, CustomerId, Amount, Method, PaymentDate, GatewayReference)
- **PaymentAllocation** (Id, PaymentId, InvoiceId, AmountAllocated)

### 10.4 Procurement

- **Supplier** (Id, TenantId, Code, Name, PaymentTermDays, LeadTimeDays)
- **PurchaseOrder** (Id, TenantId, PoNo, SupplierId, OrderDate, ExpectedDate, Status, TotalAmount)
- **PurchaseOrderLine** (Id, PurchaseOrderId, ProductVariantId, Qty, UnitCost, LineTotal)
- **GoodsReceipt** (Id, TenantId, PurchaseOrderId, ReceivedAt, WarehouseId)
- **GoodsReceiptLine** (Id, GoodsReceiptId, PurchaseOrderLineId, QtyReceived, BatchNo, ExpiryDate)

### 10.5 Platform / Tenant

- **Tenant** (Id, Name, Subdomain, Status, PlanId, BaseCurrency, Timezone, CreatedAt)
- **Plan** (Id, Code, Name, MonthlyPrice, MaxUsers, MaxSkus, MaxTxPerMonth, Features JSON)
- **Subscription** (Id, TenantId, PlanId, StartedAt, RenewsAt, Status, StripeSubId)
- **User** (Id, Email, PasswordHash, MfaEnabled, Status) — global, not tenant-scoped
- **TenantUser** (Id, TenantId, UserId, Roles, Status, InvitedAt, AcceptedAt)
- **AuditLog** (Id, TenantId, UserId, Action, EntityType, EntityId, Before JSON, After JSON, OccurredAt)

### 10.6 Key invariants

- Stock cannot go negative unless the tenant has explicitly allowed backorders in settings.
- An invoice total must equal sum of its lines + tax − discounts; enforced in app logic and a check constraint where feasible.
- A PO cannot be closed until receipts ≥ ordered quantity (within tolerance).
- Sales order confirmation reserves stock; cancellation releases it. Reservations are serialized per (warehouse, variant) using PostgreSQL transaction-scoped advisory locks (`pg_advisory_xact_lock`) combined with `SELECT ... FOR UPDATE` on the stock row.

---

## 11. API Design

### 11.1 Conventions

- REST, JSON, versioned under `/api/v1/`.
- Resources use plural nouns: `/products`, `/sales-orders`.
- Tenant resolved from subdomain or `X-Tenant-Id`; never from URL path.
- Pagination: cursor-based for large lists (`?cursor=...&limit=50`).
- Filtering: `?filter[status]=open&filter[createdAt][gte]=2026-01-01`.
- Errors: RFC 7807 Problem Details with a `traceId`.
- Idempotency: `Idempotency-Key` header required on POST for orders, payments, and stock adjustments.
- Concurrency: `If-Match` with `ETag` (derived from `xmin`) on PUT/PATCH.

### 11.2 Core endpoint surface

```
POST   /api/v1/auth/login
POST   /api/v1/auth/refresh
POST   /api/v1/auth/mfa/verify

GET    /api/v1/products
POST   /api/v1/products
GET    /api/v1/products/{id}
PATCH  /api/v1/products/{id}
POST   /api/v1/products/import                (async, returns job id)

GET    /api/v1/inventory/stock?warehouseId=&variantId=
POST   /api/v1/inventory/adjustments
POST   /api/v1/inventory/transfers
POST   /api/v1/inventory/reservations

GET    /api/v1/sales-orders
POST   /api/v1/sales-orders                   (requires Idempotency-Key)
POST   /api/v1/sales-orders/{id}/confirm
POST   /api/v1/sales-orders/{id}/cancel
POST   /api/v1/sales-orders/{id}/invoice

GET    /api/v1/invoices
POST   /api/v1/invoices/{id}/payments         (requires Idempotency-Key)

GET    /api/v1/purchase-orders
POST   /api/v1/purchase-orders
POST   /api/v1/purchase-orders/{id}/receipts

GET    /api/v1/reports/sales-summary?from=&to=&groupBy=
GET    /api/v1/reports/inventory-valuation

POST   /api/v1/webhooks                       (tenant registers their endpoint)
GET    /api/v1/audit-logs
```

### 11.3 Async operations

Long-running jobs (imports, report generation, data exports) return `202 Accepted` with a `jobId` and a polling URL. Hangfire runs them; results stored in Blob Storage with a signed URL.

### 11.4 Rate limiting

Applied at the gateway per `(tenantId, apiKeyId)` pair. Buckets: 60 req/min for write endpoints, 600 req/min for read endpoints, higher tiers get raised limits. Return `429` with `Retry-After`.

---

## 12. Security

- TLS 1.2+ enforced end-to-end; HSTS on public endpoints.
- Passwords: Argon2id with per-user salt; breached-password check against HIBP at set-time.
- JWT access tokens (15 min) + refresh tokens (rotating, 30 days, reuse detection).
- MFA via TOTP; recovery codes one-time use.
- API keys are prefixed (`sk_live_…`), hashed at rest, scoped to one tenant, with optional IP allowlist.
- CSRF protection on cookie-based sessions; CORS allowlist per tenant's configured domains.
- Input validation at the edge (FluentValidation); output encoding; parameterized queries only.
- Secrets in Azure Key Vault; no secrets in appsettings or env files committed to repo.
- File upload: MIME sniffing, virus scan, stored in Blob with signed download URLs.
- Audit every auth event, every permission change, every financial mutation.
- Admin impersonation requires a reason code and produces a red banner in the UI plus an audit entry.

---

## 13. Observability

- **Logging:** Serilog → Seq (dev) and Application Insights (prod). Every log enriched with `TenantId`, `UserId`, `TraceId`, `CorrelationId`. Error-level file logging as fallback (daily rolling, 5 MB/file, 30-file retention).
- **Tracing:** OpenTelemetry across API, DB, Redis, Hangfire, outbound HTTP.
- **Metrics:** Per-tenant SLIs (request rate, error rate, latency, queue depth). Alerting on SLO burn rate.
- **Health checks:** `/health/live` and `/health/ready`, wired into Azure App Service.
- **Tenant dashboard (internal):** per-tenant usage, error hotspots, recent errors, feature flag status.

---

## 14. Deployment & Environments

| Env | Purpose | Data |
|---|---|---|
| dev | Local + shared dev box | Synthetic seed data |
| test | Automated test runs | Reset per run |
| staging | Pre-prod mirror | Anonymized prod subset |
| prod | Customer-facing | Real data, restricted access |

CI/CD via Azure DevOps or GitHub Actions: PR → build → unit + integration tests → deploy to dev → smoke tests → manual approval to staging → manual approval to prod. Blue-green slot swaps on App Service. EF Core migrations applied by a release job, not on app startup. PostgreSQL migrations are additive (expand-contract) so blue and green can share the DB during a swap.

---

## 15. Background Jobs (Hangfire)

- Daily: low-stock scan, dunning emails, scheduled reports.
- Hourly: e-commerce sync, FX rate refresh, webhook retry sweeps.
- On-demand: product imports, bulk price updates, report generation, data exports.
- Per-tenant job queues to prevent a heavy tenant from starving others.

Use a dedicated Hangfire server (not in-process with the web app) so long jobs don't block request threads and IIS recycles don't kill running jobs.

---

## 16. Caching Strategy

- **Redis** for: session data, product lookup by barcode, price list resolution, tenant settings, idempotency keys, distributed locks.
- Cache keys namespaced by tenant: `t:{tenantId}:product:{sku}`.
- Invalidation: publish a `CatalogChanged` event on Redis Pub/Sub; subscribers evict relevant keys.
- TTLs short (1–5 min) on anything the tenant might edit; longer on immutable reference data.

---

## 17. Reporting Architecture

Avoid running analytical queries against the OLTP tables at scale. Progression:

1. **Phase 1:** read replicas of the primary PostgreSQL instance; reports hit the replica (Azure Flexible Server supports up to 5 read replicas).
2. **Phase 2:** nightly ETL to a denormalized reporting schema in the same DB, or a dedicated reporting PostgreSQL instance restored from a nightly logical backup.
3. **Phase 3:** event-driven projections into a columnar store (ClickHouse, TimescaleDB, or Azure Synapse) for tenants on Enterprise.

Pre-aggregate common metrics (daily sales by product, by customer, by warehouse) so dashboards open in <1s.

---

## 18. Roadmap (Phased Delivery)

**Phase 1 — MVP (12 weeks)**
Tenant signup, auth, catalog (no variants), single warehouse, basic sales order → invoice → payment, simple PO → GRN, dashboard with 5 core reports, Stripe billing, email notifications.

**Phase 2 — Depth (10 weeks)**
Variants, multi-warehouse, batches and expiry, RMA, dunning, price lists, bulk import, webhooks, public API, audit logs.

**Phase 3 — Scale (10 weeks)**
SSO, custom roles, custom report builder, e-commerce connectors, accounting integrations, mobile PWA for warehouse, advanced analytics.

**Phase 4 — Enterprise (ongoing)**
Database-per-tenant tier, SOC 2 audit, regional data residency, BOM/assembly, serial tracking, advanced costing methods.

---

## 19. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Cross-tenant data leak via query bug | PostgreSQL RLS with `FORCE ROW LEVEL SECURITY` + EF global query filters + integration tests that query as Tenant A and assert zero Tenant B rows returned |
| Stock oversell under concurrent orders | `pg_advisory_xact_lock` per (warehouse, variant) + `SELECT ... FOR UPDATE` + EF Core `xmin` concurrency token |
| Lost writes on payment gateway timeout | Idempotency keys on payment POST + reconciliation job matching gateway transactions to local records |
| Runaway tenant consuming shared resources | Per-tenant rate limits + per-tenant connection quotas via pgBouncer + noisy-neighbor detection alerts |
| Schema change breaks existing tenants | Expand-contract migrations: add new columns nullable, backfill, dual-write, switch reads, drop old. PostgreSQL's transactional DDL makes each step safely reversible. |
| Vendor lock-in on Azure | Abstract infra behind interfaces (IBlobStore, IQueue, ICache); use portable tech (PostgreSQL, Redis, Hangfire) |
| PII in logs | Log scrubbing at the sink; explicit allowlist of fields that may be logged; PII fields tagged at the DTO level |
| Tenant data export requests at scale | Pre-built export job with throttling; delivered as signed blob URL valid for 7 days |

---

## 20. Open Questions

1. Which payment gateway(s) for the launch region? Affects PCI scope and tokenization flow.
2. Is offline-first required for warehouse mobile? Adds conflict resolution complexity.
3. Do we need a storefront, or strictly back-office? Storefront brings scale and caching concerns.
4. Tax engine: build per jurisdiction, or integrate Avalara/TaxJar? Buy-vs-build decision with margin implications.
5. Accounting: native GL module, or always integrate with external accounting systems? Huge scope difference.

---

## 21. Appendix A — Sample Stock Reservation Flow

```
1. Sales Order confirmed
   ├─ BEGIN
   ├─ SET LOCAL app.tenant_id = :tenant_id
   ├─ SELECT pg_advisory_xact_lock(
   │      hashtextextended(:warehouse_id::text || ':' || :variant_id::text, 0))
   ├─ SELECT on_hand_qty, reserved_qty
   │    FROM stock_level
   │    WHERE tenant_id = :tenant_id
   │      AND warehouse_id = :warehouse_id
   │      AND product_variant_id = :variant_id
   │    FOR UPDATE
   ├─ IF on_hand_qty - reserved_qty < :requested_qty → RAISE 'INSUFFICIENT_STOCK'
   ├─ UPDATE stock_level SET reserved_qty = reserved_qty + :requested_qty …
   ├─ INSERT INTO stock_reservation (…)
   └─ COMMIT         -- advisory lock released automatically at commit
```

On picking/shipping, the reservation is converted to an outbound `stock_movement` (`movement_type = 'issue'`) and the reservation row is marked `fulfilled`. On cancellation, reservation is marked `released` and `reserved_qty` decreased.

Advisory locks are in-memory, cluster-wide, and released automatically at commit (when using the `_xact_` variants) — no risk of orphaned locks from a crashed session.

## 22. Appendix B — Sample Stock Valuation (Weighted Average)

```
After any receipt at unit cost C for quantity Q:
  NewAvg = ((OldAvg * OldOnHand) + (C * Q)) / (OldOnHand + Q)

After any issue of quantity Q:
  COGS for this issue = Avg * Q
  Avg unchanged
```

Persist `moving_average_cost` on `stock_level`; recalculate inside the same transaction as the stock movement.

---

*End of document.*
