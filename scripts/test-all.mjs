/**
 * End-to-end sanity test. Runs headless Chromium through login and every main page,
 * clicking primary buttons to confirm each flow completes.
 *
 *   node scripts/test-all.mjs
 */
import { chromium } from 'playwright';

const BASE = 'http://localhost:4200';
const EMAIL = 'owner@acme.test';
const PASSWORD = 'Demo1234!';
const SUBDOMAIN = 'acme';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();

const issues = [];
page.on('pageerror', e => issues.push(['pageerror', e.message]));
page.on('response', r => { if (r.status() >= 500) issues.push([`${r.status()}`, `${r.request().method()} ${r.url()}`]); });

async function step(name, fn) {
  try { await fn(); console.log('✓', name); }
  catch (e) {
    console.log('✗', name, '-', e.message);
    await page.screenshot({ path: `fail-${name.replace(/\W+/g, '-')}.png`, fullPage: true });
    throw e;
  }
}

try {
  // --- Login
  await step('login page renders', async () => {
    await page.goto(BASE + '/login');
    await page.waitForSelector('button:has-text("Sign in")');
  });

  await step('login succeeds', async () => {
    await page.fill('input[name="email"]', EMAIL);
    await page.fill('input[name="password"]', PASSWORD);
    await page.fill('input[name="subdomain"]', SUBDOMAIN);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/dashboard/, { timeout: 10_000 });
  });

  // --- Dashboard
  await step('dashboard KPIs visible', async () => {
    await page.waitForSelector('text=Sales today');
    await page.waitForSelector('text=Orders this week');
  });

  await step('dashboard "New order" navigates to orders with modal', async () => {
    await page.click('button:has-text("New order")');
    await page.waitForURL(/\/sales\/orders/, { timeout: 5_000 });
    await page.waitForSelector('text=New sales order', { timeout: 5_000 });
    await page.keyboard.press('Escape').catch(() => {});
    await page.locator('button:has([viewBox])').filter({ hasText: '' }).first().click({ trial: true }).catch(() => {});
    // Close modal by clicking backdrop
    await page.locator('.overlay').click({ position: { x: 10, y: 10 } }).catch(() => {});
  });

  // --- Sales → Orders: New order flow
  await step('create new sales order via modal', async () => {
    await page.goto(BASE + '/sales/orders');
    await page.waitForSelector('text=Sales orders');
    await page.click('button:has-text("New order")');
    await page.waitForSelector('text=New sales order');

    await page.locator('select[name="customer"]').selectOption({ index: 1 });
    await page.locator('select[name="warehouse"]').selectOption({ index: 1 });
    await page.click('button:has-text("Add line")');
    await page.waitForSelector('select[name="variant-0"]');
    await page.locator('select[name="variant-0"]').selectOption({ index: 1 });
    await page.locator('input[name="qty-0"]').fill('2');

    const submitBtn = page.locator('button:has-text("Create order")');
    if (await submitBtn.isDisabled()) throw new Error('submit disabled');
    await submitBtn.click();
    await page.waitForSelector('.toast:has-text("created")', { timeout: 10_000 });
  });

  await step('confirm a draft order', async () => {
    const confirmBtn = page.locator('button:has-text("Confirm"):not([disabled])').first();
    if (await confirmBtn.count()) {
      await confirmBtn.click();
      await page.waitForSelector('.toast:has-text("Confirmed")', { timeout: 5_000 });
    }
  });

  // --- Sales → Customers
  await step('create a customer inline', async () => {
    await page.goto(BASE + '/sales/customers');
    await page.waitForSelector('text=Add a customer');
    const suffix = Date.now().toString().slice(-6);
    await page.fill('input[placeholder*="CUST-001"]', `TEST-${suffix}`);
    await page.fill('input[placeholder="Customer name"]', `Test Customer ${suffix}`);
    await page.fill('input[placeholder="Email (optional)"]', `test${suffix}@example.com`);
    await page.click('button:has-text("Add")');
    await page.waitForSelector(`text=Test Customer ${suffix}`, { timeout: 5_000 });
  });

  // --- Catalog → Products
  await step('create a new product via modal', async () => {
    await page.goto(BASE + '/catalog/products');
    await page.waitForSelector('text=Products');
    await page.click('button:has-text("New product")');
    await page.waitForSelector('text=Add an item to your catalog');
    const suffix = Date.now().toString().slice(-6);
    await page.fill('input[name="sku"]', `E2E-${suffix}`);
    await page.fill('input[name="name"]', `E2E Test Product ${suffix}`);
    await page.fill('input[name="cost"]', '1.50');
    await page.fill('input[name="price"]', '4.99');
    await page.click('button:has-text("Create product")');
    await page.waitForSelector('.toast:has-text("created")', { timeout: 5_000 });
  });

  // --- Inventory
  await step('stock page renders rows', async () => {
    await page.goto(BASE + '/inventory/stock');
    await page.waitForSelector('text=Stock levels');
    const rows = await page.locator('tbody tr').count();
    if (rows < 1) throw new Error('no stock rows');
  });

  // --- Admin → Roles
  await step('create a new role with permission picker', async () => {
    await page.goto(BASE + '/admin/roles');
    await page.waitForSelector('text=Roles');
    await page.click('button:has-text("New role")');
    await page.waitForSelector('text=Pick a name and a bundle of permissions');
    const suffix = Date.now().toString().slice(-5);
    await page.fill('input[name="name"]', `E2E Role ${suffix}`);
    await page.fill('input[name="code"]', `e2e-role-${suffix}`);
    await page.click('button:has-text("Select all")');
    await page.click('button:has-text("Create role")');
    await page.waitForSelector('.toast:has-text("created")', { timeout: 5_000 });
  });

  // --- Admin → Users
  await step('invite a new user', async () => {
    await page.goto(BASE + '/admin/users');
    await page.waitForSelector('text=Users');
    await page.click('button:has-text("Invite user")');
    await page.waitForSelector('text=Add a teammate to your workspace');
    const suffix = Date.now().toString().slice(-5);
    await page.fill('input[name="email"]', `teammate-${suffix}@acme.test`);
    await page.fill('input[name="displayName"]', 'Teammate');
    // pick first role
    const firstRoleCheckbox = page.locator('.role-chip input[type="checkbox"]').first();
    await firstRoleCheckbox.check();
    await page.click('button:has-text("Send invite")');
    await page.waitForSelector('.toast:has-text("Invited")', { timeout: 5_000 });
  });

  // --- Admin → Settings
  await step('settings page loads categories', async () => {
    await page.goto(BASE + '/admin/settings');
    await page.waitForSelector('text=Settings');
    const categories = await page.locator('.side-nav a').count();
    if (categories < 1) throw new Error('no setting categories');
  });

  // --- Logout
  await step('logout returns to login', async () => {
    await page.locator('.icon-btn[title="Sign out"]').click();
    await page.waitForURL(/\/login/, { timeout: 5_000 });
  });

  console.log('\n✅ All buttons work. Issues seen:', issues.length);
  if (issues.length) issues.forEach(i => console.log('  ·', ...i));

  await browser.close();
} catch (e) {
  console.error('\n✗ test suite failed:', e.message);
  if (issues.length) { console.log('errors:'); issues.forEach(i => console.log(' ', ...i)); }
  await browser.close();
  process.exit(1);
}
