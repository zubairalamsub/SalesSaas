# Barcode Generation & Scanning — Design Supplement

**Companion to:** SaaS Sales & Inventory Platform — Requirements & System Design
**Scope:** Barcode generation for products and labels; barcode scanning for POS, receiving, stock operations, and counts.

---

## 1. Goals

- Every product (or variant, or batch, or serial) can carry a barcode. Generation happens server-side, on demand, cached.
- Any screen that benefits from scanning accepts input from USB HID scanners (keyboard wedge), Bluetooth scanners, and the device camera — no separate mode to switch between.
- Label printing supports both standard sheet printers (e.g., Avery sheets) and dedicated thermal label printers (Zebra ZPL, Brother/TSC via TSPL, ESC/POS receipt printers).
- Scanning is fast: sub-100 ms from scan to visible result on the POS screen in the common case.
- Works offline on mobile: scans buffer locally and reconcile on reconnect.

Out of scope for v1: RFID, NFC, computer-vision product recognition (scanning the item itself rather than its barcode).

---

## 2. Symbology Choices

Different barcode symbologies fit different jobs. The tenant picks per context; sensible defaults are shipped.

| Context | Default | Why |
|---|---|---|
| Retail-sold consumer products with a real GTIN | EAN-13 / UPC-A | Scanner ecosystems expect it; printed on the manufacturer's packaging |
| Internal SKUs without a GTIN | Code 128 | Dense, variable length, supports full ASCII |
| Short numeric codes (bin labels, warehouse locations) | Code 39 | Forgiving on low-quality prints |
| Serialized items needing more data (lot + expiry + serial) | GS1-128 or Data Matrix | GS1 Application Identifiers; Data Matrix packs more into less space |
| Mobile-first scans and links | QR | Camera-friendly, error-correcting |
| Pharma / small parts | Data Matrix | Small print area, GS1 AI support, better camera recognition than QR at small sizes |

Symbology is stored per barcode (not per tenant) so a product can have multiple barcodes of different types — a manufacturer EAN-13 for POS, plus an internal Code 128 for warehouse bins, plus a Data Matrix on the carton.

---

## 3. Data Model Additions

### 3.1 Product barcodes

The main design already gives `ProductVariant.Barcode` as a single field. Replace it with a proper child table once multi-barcode is in scope:

```sql
CREATE TABLE product_barcode (
    id                   UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id            UUID          NOT NULL,
    product_variant_id   UUID          NOT NULL REFERENCES product_variant(id),
    code                 VARCHAR(64)   NOT NULL,            -- the actual string encoded
    symbology            VARCHAR(20)   NOT NULL,            -- 'EAN13','UPCA','CODE128','CODE39','QR','DATAMATRIX','GS1-128'
    is_primary           BOOLEAN       NOT NULL DEFAULT FALSE,  -- shown on invoices/labels by default
    source               VARCHAR(20)   NOT NULL,            -- 'Manufacturer','Internal','Imported'
    pack_size            INT           NOT NULL DEFAULT 1,  -- for carton/case barcodes
    uom_id               UUID,                              -- overrides variant UoM for this barcode
    is_active            BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at           TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by           UUID          NOT NULL
);

ALTER TABLE product_barcode ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_barcode FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON product_barcode
    USING      (tenant_id = current_setting('app.tenant_id', true)::uuid)
    WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);

-- Uniqueness is per-tenant, per-symbology, and only enforced for active rows.
-- Partial unique indexes are a PostgreSQL native feature — no filter-index workaround needed.
CREATE UNIQUE INDEX ux_product_barcode_tenant_code_sym
    ON product_barcode (tenant_id, code, symbology)
    WHERE is_active = TRUE;

CREATE INDEX ix_product_barcode_variant ON product_barcode (product_variant_id);
```

The `PackSize` column is the subtle but important one: scanning a case barcode for a 12-pack returns the same product variant as the piece barcode, but with quantity 12. Avoids the common bug of selling a case at piece price.

### 3.2 Non-product barcodes (bins, containers, serials, batches)

```sql
CREATE TABLE scan_entity (
    id           UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id    UUID          NOT NULL,
    type         VARCHAR(20)   NOT NULL,       -- 'BIN','BATCH','SERIAL','CARTON','SO','PO','GRN','TRANSFER'
    entity_id    UUID          NOT NULL,       -- FK varies by type
    code         VARCHAR(64)   NOT NULL,
    symbology    VARCHAR(20)   NOT NULL DEFAULT 'CODE128'
);

ALTER TABLE scan_entity ENABLE ROW LEVEL SECURITY;
ALTER TABLE scan_entity FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON scan_entity
    USING      (tenant_id = current_setting('app.tenant_id', true)::uuid)
    WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);

CREATE UNIQUE INDEX ux_scan_entity_tenant_code ON scan_entity (tenant_id, code);
CREATE INDEX ix_scan_entity_entity ON scan_entity (type, entity_id);
```

A single global scan endpoint can resolve any code: first look it up in `product_barcode`; if no hit, look in `scan_entity`. Whatever the code refers to — a bin, a carton, a sales order printed on a pick ticket — resolving it returns a typed result the UI can dispatch on.

### 3.3 Label templates

```sql
CREATE TABLE label_template (
    id             UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id      UUID,                             -- NULL = system template available to all tenants
    code           VARCHAR(50)   NOT NULL,
    name           VARCHAR(100)  NOT NULL,
    target         VARCHAR(20)   NOT NULL,           -- 'Product','Shelf','Bin','Carton','Batch','Address'
    format         VARCHAR(20)   NOT NULL,           -- 'HTML','ZPL','TSPL','ESC_POS'
    width_mm       NUMERIC(6,2)  NOT NULL,
    height_mm      NUMERIC(6,2)  NOT NULL,
    dpi_mono       INT           NOT NULL DEFAULT 203,
    template_body  TEXT          NOT NULL,           -- Handlebars for HTML, raw ZPL with ^FN placeholders for ZPL
    is_default     BOOLEAN       NOT NULL DEFAULT FALSE,
    is_active      BOOLEAN       NOT NULL DEFAULT TRUE
    -- concurrency: xmin (Npgsql maps automatically)
);

ALTER TABLE label_template ENABLE ROW LEVEL SECURITY;
ALTER TABLE label_template FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON label_template
    USING      (tenant_id IS NULL OR tenant_id = current_setting('app.tenant_id', true)::uuid)
    WITH CHECK (tenant_id IS NULL OR tenant_id = current_setting('app.tenant_id', true)::uuid);
```

Tenants clone a system template, tweak, mark as default. Non-technical tenants use a visual label designer; technical ones can drop into raw ZPL.

---

## 4. Barcode Generation

### 4.1 Library choice

- **Server (C#):** `ZXing.Net` for 1D and 2D generation. `BarcodeLib` is an alternative for 1D-only with simpler API.
- **Alternative for SVG output:** `NetBarcode` or a hand-written renderer. Preferred when labels are printed as HTML/PDF because SVG scales cleanly across DPIs.
- **Client (Angular):** `@zxing/library` for display; no server round-trip needed for on-screen rendering.

### 4.2 Generation endpoint

A cacheable HTTP endpoint returns the rendered barcode:

```
GET /api/v1/barcodes/render
    ?code=7290011984227
    &symbology=EAN13
    &format=PNG          (PNG | SVG | PDF)
    &width=300
    &height=100
    &includeText=true
```

Response headers:
- `Content-Type: image/png` (or `image/svg+xml`, `application/pdf`)
- `Cache-Control: public, max-age=86400, immutable`
- `ETag` = hash of the input params

Rendered output is cached in Redis for 24 hours keyed by the same hash; a cold-cache generation for a Code 128 takes ~3 ms on a warm JIT. Under load the first request per unique code pays; the rest are Redis hits.

### 4.3 C# service sketch

```csharp
public interface IBarcodeRenderer
{
    byte[] Render(string code, BarcodeSymbology symbology, BarcodeFormat format,
                  int widthPx, int heightPx, bool includeText);
}

public sealed class ZXingBarcodeRenderer : IBarcodeRenderer
{
    public byte[] Render(string code, BarcodeSymbology sym, BarcodeFormat fmt,
                         int w, int h, bool includeText)
    {
        Validate(code, sym);                                   // throws on invalid check digit, wrong length

        var writer = new BarcodeWriterPixelData
        {
            Format = MapSymbology(sym),
            Options = new EncodingOptions
            {
                Width = w,
                Height = h,
                Margin = 2,
                PureBarcode = !includeText
            }
        };

        var pixels = writer.Write(code);
        return fmt switch
        {
            BarcodeFormat.Png  => PixelDataToPng(pixels),
            BarcodeFormat.Svg  => ZXingSvgRender(code, sym, w, h, includeText),
            BarcodeFormat.Pdf  => EmbedInPdf(pixels, w, h),
            _ => throw new NotSupportedException()
        };
    }

    private static void Validate(string code, BarcodeSymbology sym)
    {
        switch (sym)
        {
            case BarcodeSymbology.EAN13:
                if (code.Length != 13 || !code.All(char.IsDigit))
                    throw new InvalidBarcodeException("EAN-13 must be 13 digits");
                if (!Ean13CheckDigitValid(code))
                    throw new InvalidBarcodeException("EAN-13 check digit mismatch");
                break;
            case BarcodeSymbology.UPCA:
                if (code.Length != 12 || !code.All(char.IsDigit))
                    throw new InvalidBarcodeException("UPC-A must be 12 digits");
                break;
            // …
        }
    }
}
```

Validation is server-side and the source of truth. Clients that show a live preview run the same check (a tiny wasm-compiled validator) but the server re-validates on save.

### 4.4 Generating new codes

When a product is created without a supplied barcode, the system generates one. Two strategies, tenant-configurable:

- **Sequential internal:** `T{tenantShortCode}-{zero-padded-serial}` encoded as Code 128. Human-readable, easy to debug, unique per tenant.
- **Random GS1:** for tenants with a GS1 company prefix, generate EAN-13 codes sequential to their prefix with a valid check digit.

```csharp
public string NextInternalBarcode(Guid tenantId)
{
    var seq = _sequences.Next("barcode." + tenantId);        // PG sequence or Redis INCR
    var shortCode = _tenantCache.Get(tenantId).ShortCode;    // e.g. "ACM"
    return $"T{shortCode}-{seq:D8}";
}
```

PostgreSQL sequences work well for this — one per tenant (`CREATE SEQUENCE barcode_{tenant}_seq`) avoids contention, or use Redis `INCR` which is effectively free and doesn't need a migration per tenant.

### 4.5 Label PDF generation

For sheet printing (Avery-style), generate a PDF of N-up labels on demand:

```
POST /api/v1/labels/print
Content-Type: application/json

{
  "templateId": "3f…",
  "items": [
    { "productVariantId": "…", "quantity": 4 },
    { "productVariantId": "…", "quantity": 1 }
  ],
  "startPosition": 3          // skip first 2 used cells on a partially-used sheet
}
```

Response: `202 Accepted` + `jobId` for anything over ~50 labels; inline PDF otherwise. Uses QuestPDF (MIT) or similar — avoid iTextSharp due to AGPL license implications in SaaS hosting.

### 4.6 Thermal label printing (ZPL/TSPL)

For Zebra printers the server composes raw ZPL rather than rendering to image — it's an order of magnitude faster and crisper:

```
^XA
^PW406
^LL203
^FO20,20^A0N,28,28^FD{{ProductName}}^FS
^FO20,60^BY2^BCN,80,Y,N,N^FD{{Barcode}}^FS
^FO20,170^A0N,22,22^FD{{Price}} {{Currency}}^FS
^XZ
```

Placeholders are filled at print time. Delivery to the printer:

1. **Browser-direct to networked printer:** Angular POSTs ZPL to `http://<printer-ip>/pstprnt` from within the LAN. Browsers block cross-origin to IP literals in most cases, so wrap in a small printer-relay agent installed on the counter PC.
2. **Printer-relay agent:** a tiny Windows tray app (or Docker container) listening on `localhost:9100`. Receives print jobs from the web app via WebSocket or HTTP, forwards to configured printers. Polls a cloud queue so remote jobs work too.
3. **Cloud print services:** PrintNode, Printiq. Simpler ops, added cost, another vendor.

The printer-relay route is recommended: clean separation, works for any printer protocol, can be shipped as a single-file binary and auto-updates.

---

## 5. Barcode Scanning

### 5.1 Input channels

Three channels feed into one pipeline:

| Channel | Mechanism | Notes |
|---|---|---|
| USB HID scanner | Scanner emulates a keyboard, types the code + Enter | Works anywhere a text input has focus; no drivers needed |
| Bluetooth HID scanner | Same as USB, paired as a BT keyboard | Useful for mobile PWAs |
| Device camera (mobile/PWA) | `BarcodeDetector` API (Chrome-family) or `@zxing/browser` fallback | For staff using phones/tablets |

All three feed a single `ScanService` on the frontend; screens subscribe to the event stream.

### 5.2 Keyboard-wedge detection

HID scanners dump the whole code within a few milliseconds, much faster than human typing. A global listener detects this pattern and routes the code regardless of which input has focus:

```typescript
// Simplified
@Injectable({ providedIn: 'root' })
export class ScanService {
  private buffer = '';
  private lastKeyAt = 0;
  private readonly threshold = 40;          // ms between keys; scanners are under 20ms

  readonly scan$ = new Subject<ScanEvent>();

  constructor(@Inject(DOCUMENT) private doc: Document) {
    doc.addEventListener('keydown', (e) => this.onKey(e));
  }

  private onKey(e: KeyboardEvent) {
    const now = performance.now();
    const delta = now - this.lastKeyAt;
    if (delta > 300) this.buffer = '';       // user-typing gap: reset
    this.lastKeyAt = now;

    if (e.key === 'Enter') {
      if (this.buffer.length >= 4) {
        this.scan$.next({ code: this.buffer, source: 'hid' });
        e.preventDefault();
      }
      this.buffer = '';
      return;
    }

    if (e.key.length === 1) this.buffer += e.key;
  }
}
```

Refinements worth adding:
- Minimum-length threshold per symbology to avoid treating a user's word into a text box as a scan.
- A "scan mode" toggle for screens where typing into text areas is expected (product description editing, etc.).
- Some scanners support a prefix/suffix (STX/ETX) — if configured, much more reliable than timing heuristics.

### 5.3 Camera scanning

Prefer the native `BarcodeDetector` when available (near-zero overhead, hardware-accelerated). Fall back to ZXing-wasm:

```typescript
async function detect(videoEl: HTMLVideoElement): Promise<string | null> {
  if ('BarcodeDetector' in window) {
    const det = new (window as any).BarcodeDetector({
      formats: ['ean_13','upc_a','code_128','code_39','qr_code','data_matrix']
    });
    const codes = await det.detect(videoEl);
    return codes[0]?.rawValue ?? null;
  }
  // fallback
  return zxingDetect(videoEl);
}
```

UX rules learned the hard way:
- Rectangular guide overlay tuned to the expected symbology (tall rectangle for EAN-13, square for QR/Data Matrix).
- Torch toggle on mobile when available (`ImageCapture.setOptions({ torch: true })`).
- Short success-sound (20–40 ms beep) + haptic pulse. Silent scanning leaves the user unsure.
- Debounce the same code within 800 ms so walking past a scanned item doesn't rescan it.
- After a successful scan, don't auto-close the camera in bulk workflows (receiving, counting); close it explicitly.

### 5.4 Scan resolution endpoint

One endpoint does the lookup and returns a discriminated union the UI dispatches on:

```
GET /api/v1/scan/resolve?code=7290011984227

200 OK
{
  "kind": "product",                              // 'product' | 'bin' | 'batch' | 'serial' | 'order' | 'po' | 'grn' | 'unknown'
  "productVariantId": "3f…",
  "productName": "Basmati Rice 5kg",
  "barcode": "7290011984227",
  "symbology": "EAN13",
  "packSize": 1,
  "uomCode": "EA",
  "sellingPrice": { "amount": 12.50, "currency": "USD" },
  "onHandByWarehouse": [
    { "warehouseId": "…", "onHand": 42, "reserved": 5 }
  ]
}
```

For an unknown code the response is `{ "kind": "unknown", "code": "..." }` so the UI can offer "Create product with this barcode?" instead of just failing.

Resolution is a Redis-cached read (key `scan:{tenantId}:{code}`) with a 60-second TTL and pub/sub invalidation on product or barcode changes.

---

## 6. Workflows

### 6.1 POS scan-to-sell

1. Cashier focuses the order screen.
2. Scans item → `ScanService.scan$` fires → call `/scan/resolve`.
3. `kind == "product"` → add line with quantity `packSize`; if already on the order, increment by `packSize`.
4. Repeat. Any payment barcode (e.g., a staff ID card) is handled on a dedicated screen, not here, to avoid accidental capture.
5. On checkout, print receipt with an order barcode so returns can be scanned back in.

Edge cases:
- Scale-embedded EAN-13 (prefix `2…` embedded weight): detect and route to weighted-item pricing.
- Coupon barcodes (`99…` prefix, tenant-configured): apply a discount rule instead of adding a line.
- Unknown code during a rush: queue to an "unknown scans" tray; cashier types a temporary line item, admin reviews later.

### 6.2 Goods Received (GRN)

1. Receiver opens the PO on a tablet, scans the PO barcode on the paperwork → screen loads the PO.
2. For each box received, scans the product barcode. App looks up the PO line, increments received quantity by `packSize`.
3. If the variant isn't on the PO, app prompts: "This SKU isn't on this PO. Add as unexpected line?"
4. Scanner supports a running total; batch/expiry entered once per batch (not per scan).
5. On submit, a GRN is created, `StockMovement` rows posted, stock levels updated.

### 6.3 Stock transfer (warehouse to warehouse)

Two-step flow with a pick at source and a put at destination, both scan-driven. Status progresses `Draft → InTransit → Received` with scan confirmation at each step. Reconciliation at the end flags anything missing or extra.

### 6.4 Cycle count

1. Manager selects a section (bin range, category, or random sample).
2. Counter opens the mobile PWA, scans the bin barcode → screen lists expected products in that bin.
3. Counter scans each product; enters the counted quantity.
4. App shows variance live (counted vs system). Flagged items highlighted.
5. Supervisor approves or investigates variances; approved adjustments post as `StockMovement` with type `Adjustment`.

Scans buffer locally (IndexedDB) and flush when online; nothing is lost if the Wi-Fi drops mid-count.

### 6.5 Picking

Sales order → pick ticket → scan-driven pick:

1. Picker scans the pick ticket barcode → order loads.
2. For each line, picker walks to the bin (shown on screen with bin barcode to confirm arrival).
3. Scans bin → scans product → enters qty. Mismatch alerts.
4. Completes pick; system transitions order status and readies it for shipping.

---

## 7. Offline Handling

Mobile workflows must keep working on poor connectivity:

- **Scan queue:** scans recorded to IndexedDB first, posted to API on an exponential backoff.
- **Optimistic product lookup:** a client-side catalog subset (active products, barcodes, prices) is cached in IndexedDB on app launch, refreshed incrementally. Scan resolution hits local cache first, falls through to API if missed.
- **Conflict resolution:** the server-issued transaction IDs are deterministic (client-generated GUIDs with the scan), so replay on reconnect is idempotent. Duplicate submits return the existing result.
- **Stale price protection:** if offline for more than N hours, POS blocks checkout (configurable per tenant; defaults to 4h).

---

## 8. API Surface

```
# Barcode management
GET    /api/v1/products/{variantId}/barcodes
POST   /api/v1/products/{variantId}/barcodes
PATCH  /api/v1/products/{variantId}/barcodes/{barcodeId}
DELETE /api/v1/products/{variantId}/barcodes/{barcodeId}
POST   /api/v1/products/{variantId}/barcodes/generate     -- auto-generate internal code

# Rendering
GET    /api/v1/barcodes/render?code=&symbology=&format=&width=&height=

# Labels
GET    /api/v1/label-templates
POST   /api/v1/label-templates
POST   /api/v1/labels/print                                -- returns PDF or job id
POST   /api/v1/labels/zpl                                  -- returns ZPL for thermal printing

# Scanning
GET    /api/v1/scan/resolve?code=
POST   /api/v1/scan/batch                                  -- flush offline scan queue

# Print relay agent
POST   /api/v1/print-agents                                -- register an agent for a workstation
GET    /api/v1/print-agents/{id}/jobs                      -- agent polls for jobs
POST   /api/v1/print-agents/{id}/jobs/{jobId}/ack
```

All endpoints carry the usual permission checks: `catalog.barcodes.manage`, `inventory.labels.print`, `pos.sell`, `inventory.cycle_count.execute`, etc.

---

## 9. Permissions Added

Additions to the permission catalog from the RBAC supplement:

```
catalog.barcodes.view
catalog.barcodes.manage
catalog.labels.templates.view
catalog.labels.templates.manage
inventory.labels.print
inventory.scan.resolve                    (usually granted to all operational roles)
pos.sell                                  (required for checkout screen)
print.agents.register
print.agents.view
```

---

## 10. Performance Targets

| Operation | Target |
|---|---|
| Scan → UI feedback (common case, warm cache) | < 80 ms |
| Scan resolve API (P95) | < 60 ms |
| Barcode image render (Redis-cached) | < 10 ms |
| Barcode image render (cold) | < 50 ms for 1D, < 80 ms for Data Matrix / QR |
| Label PDF, 30 labels | < 500 ms |
| ZPL label print, per label | < 150 ms end-to-end (API → agent → printer) |

Pre-warming the renderer cache on product creation (fire-and-forget) removes the cold-render hit from the POS path.

---

## 11. Security & Integrity

- **Never trust scan input as identity.** A scanned staff badge is just another input into the same login flow with its own credential check; it doesn't bypass auth.
- **Never trust barcode for price.** Price always comes from the product record (or scale-embedded weight decoded server-side), not from inside the barcode string.
- **Validate on ingest.** Invalid check digits rejected at save time, not at print time.
- **Rate-limit scan endpoints per user** (e.g., 100 req/sec) to catch malfunctioning scanners that dump garbage.
- **Audit barcode changes.** Re-binding a barcode to a different product is a sensitive operation — log it, and flag if it happens on a product with recent sales (possible price-mismatch fraud).

---

## 12. Testing

- Golden-image tests for renderer output (byte-for-byte for ZPL, pixel-tolerant compare for PNG).
- Integration test: create product → auto-generate barcode → resolve scan → match variant.
- Fuzz the scan listener with random key timings to confirm the wedge-detection heuristic doesn't misfire on fast typers.
- Physical device matrix: at minimum one Honeywell and one Zebra handheld over USB; one Bluetooth scanner; one camera-only mobile. Run the standard workflows once per release.
- ZPL outputs validated on the actual printer (or on Labelary's online simulator in CI) — ZPL spec is fiddly and printers disagree on edge cases.

---

## 13. Implementation Order

Suggested build order, each deliverable shippable on its own:

1. `product_barcode` table + CRUD + uniqueness enforcement. Legacy `Barcode` column backfilled then dropped.
2. Barcode render endpoint + Redis cache. Used initially just for product-detail screens.
3. Scan resolution endpoint (product-only in first cut).
4. `ScanService` on the Angular side with keyboard-wedge detection; integrate into POS first.
5. Label templates (system-seeded) + sheet PDF printing.
6. Camera scanning on the mobile PWA; roll out to cycle count first (lowest stakes).
7. ZPL rendering + printer-relay agent.
8. Offline scan queue + conflict-safe replay.
9. Extended entity scans (bins, POs, transfers, batches).
10. Scale-embedded EAN-13 handling and coupon codes (POS niceties).

---

## 14. Open Design Decisions

1. **Render engine for labels:** HTML-via-headless-Chromium (rich, slow) vs QuestPDF (fast, programmatic, less designer-friendly) vs raw ZPL for thermal only. Recommend QuestPDF for sheets and raw ZPL for thermal; skip headless Chromium.
2. **Printer-relay agent distribution:** single-file .NET self-contained exe vs Docker vs Windows service. Customer-facing installer wins for adoption; Docker for the technical tier.
3. **2D for serials:** Data Matrix or QR? Data Matrix wins on small parts; QR wins for phone scans. Pick one per tenant; don't mix on the same label.
4. **GS1 Application Identifiers:** support `(01) GTIN (10) Lot (17) Expiry (21) Serial` parsing for GS1-128 and Data Matrix. Non-trivial parser; a small library exists in Go (`gs1parser`) that's worth porting, or wrap via a service.

---

*End of supplement.*
