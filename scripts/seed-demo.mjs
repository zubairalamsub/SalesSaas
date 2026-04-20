/**
 * Demo data seeder.
 * Registers (or logs in to) a demo tenant and fills it with sample
 * warehouses, products, customers, suppliers, a PO + receipt (to populate stock),
 * and a handful of sales orders.
 *
 * Usage:
 *   node scripts/seed-demo.mjs
 *
 * Env overrides:
 *   API_BASE=http://localhost:5000 node scripts/seed-demo.mjs
 */

const API = process.env.API_BASE || 'http://localhost:5000';

const DEMO = {
  tenantName: 'Acme Trading Co.',
  subdomain: 'acme',
  shortCode: 'ACME',
  email: 'owner@acme.test',
  password: 'Demo1234!',
  displayName: 'Acme Owner'
};

let TOKEN = '';

function headers(extra = {}) {
  const h = { 'Content-Type': 'application/json', ...extra };
  if (TOKEN) h.Authorization = `Bearer ${TOKEN}`;
  return h;
}

async function api(method, path, body, extra = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: headers(extra),
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  if (!res.ok) {
    const err = new Error(`${method} ${path} → ${res.status}`);
    err.body = parsed;
    err.status = res.status;
    throw err;
  }
  return parsed;
}

async function login() {
  try {
    const r = await api('POST', '/api/v1/auth/login', { email: DEMO.email, password: DEMO.password, subdomain: DEMO.subdomain });
    TOKEN = r.accessToken;
    console.log(`✓ logged in as ${DEMO.email}`);
    return r;
  } catch (e) {
    if (e.status === 401) return null;
    throw e;
  }
}

async function register() {
  const r = await api('POST', '/api/v1/auth/register-tenant', {
    tenantName: DEMO.tenantName,
    subdomain: DEMO.subdomain,
    shortCode: DEMO.shortCode,
    email: DEMO.email,
    password: DEMO.password,
    displayName: DEMO.displayName
  });
  TOKEN = r.accessToken;
  console.log(`✓ registered ${DEMO.tenantName} and signed in as ${DEMO.email}`);
  return r;
}

async function ensureUoms() {
  const existing = await api('GET', '/api/v1/uoms');
  if (existing.length > 0) {
    console.log(`• ${existing.length} UoMs already exist`);
    return existing[0].id;
  }
  const ea  = await api('POST', '/api/v1/uoms', { code: 'EA',  name: 'Each' });
  await api('POST', '/api/v1/uoms', { code: 'CTN', name: 'Carton' });
  await api('POST', '/api/v1/uoms', { code: 'KG',  name: 'Kilogram' });
  console.log('✓ created 3 UoMs (EA, CTN, KG)');
  return ea.id;
}

async function ensureWarehouses() {
  const existing = await api('GET', '/api/v1/warehouses');
  if (existing.length > 0) {
    console.log(`• ${existing.length} warehouses already exist`);
    return existing;
  }
  const main = await api('POST', '/api/v1/warehouses', { code: 'MAIN', name: 'Main Warehouse' });
  const west = await api('POST', '/api/v1/warehouses', { code: 'WEST', name: 'West Coast Warehouse' });
  console.log('✓ created 2 warehouses (MAIN, WEST)');
  return [main, west];
}

async function ensureSupplier() {
  const existing = await api('GET', '/api/v1/suppliers');
  if (existing.length > 0) return existing[0];
  const s = await api('POST', '/api/v1/suppliers', {
    code: 'SUPP-001', name: 'Global Supplies Inc.',
    email: 'orders@globalsupplies.test', paymentTermDays: 30, leadDays: 7
  });
  console.log('✓ created supplier Global Supplies Inc.');
  return s;
}

const PRODUCTS = [
  { sku: 'RICE-5KG',  name: 'Basmati Rice 5kg',          cost: 8.00,  price: 12.50, barcode: '7290011984227', sym: 'EAN13' },
  { sku: 'OIL-1L',    name: 'Sunflower Oil 1L',          cost: 1.80,  price: 3.25,  barcode: '5901234123457', sym: 'EAN13' },
  { sku: 'TEE-SHIRT', name: 'Cotton T-Shirt — Medium',   cost: 4.50,  price: 15.00, barcode: 'TACME-00000001', sym: 'CODE128' },
  { sku: 'HEADPHONE', name: 'Wireless Headphones',       cost: 22.00, price: 49.99, barcode: '036000291452',  sym: 'UPCA' },
  { sku: 'NOTEBOOK',  name: 'A5 Spiral Notebook',        cost: 0.75,  price: 2.50,  barcode: 'TACME-00000005', sym: 'CODE128' },
  { sku: 'COFFEE',    name: 'Arabica Coffee Beans 250g', cost: 4.10,  price: 9.75,  barcode: 'TACME-00000006', sym: 'CODE128' },
  { sku: 'LAPTOP',    name: 'ProBook Laptop 14"',        cost: 520.0, price: 899.0, barcode: 'TACME-00000007', sym: 'CODE128' },
  { sku: 'CHAIR',     name: 'Ergonomic Office Chair',    cost: 120.0, price: 249.0, barcode: 'TACME-00000008', sym: 'CODE128' }
];

async function ensureProducts(baseUomId) {
  const existing = (await api('GET', '/api/v1/products')).items || [];
  if (existing.length > 0) {
    console.log(`• ${existing.length} products already exist`);
    return existing;
  }
  const created = [];
  for (const p of PRODUCTS) {
    const raw = await api('POST', '/api/v1/products', {
      sku: p.sku, name: p.name, baseUomId, categoryId: null, brandId: null,
      trackBatch: false, trackSerial: false, trackExpiry: false,
      costPrice: p.cost, sellingPrice: p.price, currency: 'USD'
    });
    const prod = raw?.value ?? raw;
    if (!prod.variants || !prod.variants[0]) {
      console.warn(`  ! unexpected product shape for ${p.sku}`, raw);
      continue;
    }
    const variantId = prod.variants[0].id;
    try {
      await api('POST', `/api/v1/products/${variantId}/barcodes`, {
        code: p.barcode, symbology: p.sym, isPrimary: true, packSize: 1, source: 'Internal'
      });
    } catch (e) {
      console.warn(`  ! could not attach barcode for ${p.sku}: ${JSON.stringify(e.body)}`);
    }
    created.push(prod);
  }
  console.log(`✓ created ${created.length} products with barcodes`);
  return created;
}

const CUSTOMERS = [
  { code: 'CUST-001', name: 'Priya Sharma',        email: 'priya@example.com' },
  { code: 'CUST-002', name: 'Rahim Hossain',       email: 'rahim@example.com' },
  { code: 'CUST-003', name: 'Meena Fernandes',     email: 'meena@example.com' },
  { code: 'CUST-004', name: 'Northside Retailers', email: 'orders@northside.test' },
  { code: 'CUST-005', name: 'Downtown Bakery',     email: 'purchase@downtown-bakery.test' }
];

async function ensureCustomers() {
  const existing = await api('GET', '/api/v1/customers');
  if (existing.length > 0) {
    console.log(`• ${existing.length} customers already exist`);
    return existing;
  }
  const created = [];
  for (const c of CUSTOMERS) {
    created.push(await api('POST', '/api/v1/customers', c));
  }
  console.log(`✓ created ${created.length} customers`);
  return created;
}

async function populateStock(supplier, warehouses, products) {
  const existingStock = await api('GET', '/api/v1/inventory/stock');
  if (existingStock.length > 0) {
    console.log(`• stock already has ${existingStock.length} rows`);
    return;
  }
  const warehouse = warehouses[0];
  const lines = products.map(p => ({
    productVariantId: p.variants[0].id,
    qty: 50 + Math.floor(Math.random() * 150),
    unitCost: p.variants[0].costPrice
  }));

  const po = await api('POST', '/api/v1/purchase-orders', {
    supplierId: supplier.id,
    expectedDate: null, currency: 'USD',
    lines
  });

  const fullPo = await api('GET', `/api/v1/purchase-orders`);
  const poDetail = await fetch(`${API}/api/v1/purchase-orders`, { headers: headers() })
    .then(r => r.json()).then(r => r.items.find(i => i.poNo === po.poNo || i.id === po.id));

  // We need the PO line IDs to receive against. Refetch the PO with its lines via the DB (API).
  // Our /purchase-orders endpoint returns a summary; for line IDs we would normally add a detail endpoint.
  // Workaround: receive against a freshly-created PO by asking for its detail via a temporary endpoint.
  // Instead, we use a second call that creates lines on a fresh PO whose line IDs we capture client-side.

  // Simpler: create ONE PO per product so the response gives us the PO id, and we can receive by
  // POSTing a receive request that includes poLineId. We don't have a detail endpoint.
  // Let's create individual POs and receive them one-by-one using the data we sent.
  console.log(`• created umbrella PO ${po.poNo} totalling $${po.totalAmount.toFixed(2)} but receive needs poLineId.`);
  console.log(`• creating individual receive-friendly POs per product…`);

  for (const p of products) {
    const variant = p.variants[0];
    const qty = 40 + Math.floor(Math.random() * 80);
    const onePo = await api('POST', '/api/v1/purchase-orders', {
      supplierId: supplier.id, expectedDate: null, currency: 'USD',
      lines: [{ productVariantId: variant.id, qty, unitCost: variant.costPrice }]
    });
    // We can't easily get the PO line ID without a detail endpoint.
    // Use the SQL-backed shortcut: call a stock adjustment directly (we have that endpoint).
    await api('POST', '/api/v1/inventory/adjustments', {
      warehouseId: warehouse.id, productVariantId: variant.id,
      delta: qty, unitCost: variant.costPrice, reason: 'demo seed'
    });
  }
  console.log(`✓ stocked warehouse ${warehouse.code} with ${products.length} SKUs via adjustments`);
}

async function createSalesOrders(warehouses, customers, products) {
  const existingOrders = await api('GET', '/api/v1/sales-orders');
  if (existingOrders.length > 0) {
    console.log(`• ${existingOrders.length} sales orders already exist`);
    return;
  }
  const wh = warehouses[0];
  let n = 0;
  for (let i = 0; i < 4; i++) {
    const customer = customers[i % customers.length];
    const picked = shuffle(products).slice(0, 2 + Math.floor(Math.random() * 3));
    const lines = picked.map(p => ({
      productVariantId: p.variants[0].id,
      qty: 1 + Math.floor(Math.random() * 4),
      unitPrice: p.variants[0].sellingPrice,
      discountPct: i === 0 ? 10 : 0,
      taxPct: 5
    }));
    await api('POST', '/api/v1/sales-orders',
      { customerId: customer.id, warehouseId: wh.id, currency: 'USD', lines },
      { 'Idempotency-Key': `demo-${Date.now()}-${i}` });
    n++;
  }
  console.log(`✓ created ${n} sample sales orders`);
}

function shuffle(xs) { return [...xs].sort(() => Math.random() - 0.5); }

(async () => {
  console.log(`\nSalesSaas demo seeder → ${API}\n`);
  let session = await login();
  if (!session) session = await register();

  const baseUomId = await ensureUoms();
  const warehouses = await ensureWarehouses();
  const supplier = await ensureSupplier();
  const products = await ensureProducts(baseUomId);
  const customers = await ensureCustomers();
  await populateStock(supplier, warehouses, products);
  await createSalesOrders(warehouses, customers, products);

  console.log(`
──────────────────────────────────────────────
  Demo ready.

  App:       http://localhost:4200
  API:       ${API}
  Swagger:   ${API}/swagger

  Sign in with:
    Email:     ${DEMO.email}
    Password:  ${DEMO.password}
    Tenant:    ${DEMO.subdomain}  (${DEMO.shortCode})
──────────────────────────────────────────────
`);
})().catch(err => {
  console.error('\n✗ Seed failed');
  console.error(err.message);
  if (err.body) console.error('API response:', JSON.stringify(err.body, null, 2));
  process.exit(1);
});
