import { chromium } from 'playwright';

const BASE = 'http://localhost:4200';
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext();
const page = await ctx.newPage();

const errors = [];
page.on('console', m => {
  if (m.type() === 'error') { console.log('[console error]', m.text()); errors.push(m.text()); }
});
page.on('pageerror', e => { console.log('[pageerror]', e.message); errors.push(e.message); });
page.on('response', async r => {
  if (r.status() >= 400) console.log(`[${r.status()}] ${r.request().method()} ${r.url()}`);
});

await page.goto(BASE + '/login');
await page.waitForLoadState('networkidle');
await page.fill('input[name="email"]', 'owner@acme.test');
await page.fill('input[name="password"]', 'Demo1234!');
await page.fill('input[name="subdomain"]', 'acme');
await page.click('button[type="submit"]');

await page.waitForURL(/\/dashboard/, { timeout: 10000 }).catch(() => null);
await page.waitForLoadState('networkidle').catch(() => null);
await page.waitForTimeout(2000);

console.log('\nurl after login:', page.url());
await page.screenshot({ path: 'diag-dashboard.png', fullPage: true });
console.log('screenshot saved: diag-dashboard.png');

// Try clicking the Orders menu item
const ordersLink = page.locator('a[href="/sales/orders"], a:has-text("Orders")').first();
if (await ordersLink.count()) {
  await ordersLink.click();
  await page.waitForTimeout(1500);
  console.log('url after click Orders:', page.url());
  await page.screenshot({ path: 'diag-orders.png', fullPage: true });

  const newBtn = page.locator('button:has-text("New order")').first();
  if (await newBtn.count()) {
    console.log('New order button visible:', await newBtn.isVisible());
    console.log('New order button enabled:', !(await newBtn.isDisabled()));
    await newBtn.click({ force: true }).catch(e => console.log('click failed:', e.message));
    await page.waitForTimeout(1000);
    await page.screenshot({ path: 'diag-modal.png', fullPage: true });
  } else {
    console.log('New order button NOT FOUND');
  }
}

console.log('\nerrors seen:', errors.length);
await browser.close();
