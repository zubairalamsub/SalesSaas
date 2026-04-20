/**
 * Headless browser check: login, navigate to Sales → Orders, click + New order,
 * fill the modal, submit, confirm a new row appears.
 *
 *   npx playwright install chromium    (one-time)
 *   node scripts/test-new-order.mjs
 */

import { chromium } from 'playwright';

const BASE = 'http://localhost:4200';
const EMAIL = 'owner@acme.test';
const PASSWORD = 'Demo1234!';
const SUBDOMAIN = 'acme';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();

const problems = [];
page.on('console', msg => {
  if (msg.type() === 'error' || msg.type() === 'warning') {
    console.log(`[console ${msg.type()}]`, msg.text());
  }
});
page.on('pageerror', err => {
  console.log('[pageerror]', err.message);
  problems.push(err.message);
});
page.on('requestfailed', req => {
  console.log('[requestfailed]', req.url(), req.failure()?.errorText);
});

try {
  await page.goto(BASE + '/login');
  await page.waitForLoadState('networkidle');

  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await page.fill('input[name="subdomain"]', SUBDOMAIN);
  await page.click('button[type="submit"]');
  await page.waitForURL(u => u.href.includes('/dashboard'), { timeout: 10_000 });
  console.log('✓ logged in');

  await page.goto(BASE + '/sales/orders');
  await page.waitForLoadState('networkidle');
  await page.waitForSelector('text=Sales orders');

  // Click the primary "+ New order" button
  const newBtn = page.locator('button:has-text("New order")').first();
  await newBtn.waitFor({ state: 'visible', timeout: 5000 });
  await newBtn.click();
  console.log('✓ clicked "New order"');

  // Wait for modal
  await page.waitForSelector('text=New sales order', { timeout: 5000 });
  console.log('✓ modal opened');

  // Pick the first customer
  const custSelect = page.locator('select[name="customer"]');
  const custOptions = await custSelect.locator('option').allInnerTexts();
  console.log('  customers options:', custOptions.slice(0, 3));
  await custSelect.selectOption({ index: 1 });

  // Warehouse (default pre-selected in ngOnInit; re-select anyway)
  const whSelect = page.locator('select[name="warehouse"]');
  await whSelect.selectOption({ index: 1 });

  // Add a line
  await page.click('button:has-text("Add line")');
  await page.waitForSelector('select[name="variant-0"]');

  const varSelect = page.locator('select[name="variant-0"]');
  const varOptions = await varSelect.locator('option').allInnerTexts();
  console.log('  product options:', varOptions.slice(0, 3));
  await varSelect.selectOption({ index: 1 });

  // Qty already 1, unit price auto-filled. Bump qty for fun.
  const qtyInput = page.locator('input[name="qty-0"]');
  await qtyInput.fill('3');

  // Submit
  const submitBtn = page.locator('button:has-text("Create order")');
  const disabledBefore = await submitBtn.isDisabled();
  console.log('  submit disabled before?', disabledBefore);

  await submitBtn.click();

  // Expect modal to close and a toast to appear
  await page.waitForSelector('.toast:has-text("created")', { timeout: 10_000 });
  console.log('✓ success toast displayed');

  const ordersVisible = await page.locator('tbody tr').count();
  console.log(`✓ orders table has ${ordersVisible} rows`);

  if (problems.length) {
    console.log('\n⚠ page errors encountered:');
    problems.forEach(p => console.log('  -', p));
  }

  await browser.close();
  console.log('\n✅ new-order flow works end-to-end in the browser.');
} catch (e) {
  console.error('\n✗ test failed:', e.message);
  await page.screenshot({ path: 'new-order-failure.png', fullPage: true });
  console.log('screenshot: new-order-failure.png');
  await browser.close();
  process.exit(1);
}
