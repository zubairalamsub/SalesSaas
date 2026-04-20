import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
page.on('pageerror', e => console.log('[pageerror]', e.message));
page.on('console', m => { if (m.type() === 'error') console.log('[console]', m.text()); });

await page.goto('http://localhost:4200/login');
await page.fill('input[name="email"]', 'owner@acme.test');
await page.fill('input[name="password"]', 'Demo1234!');
await page.fill('input[name="subdomain"]', 'acme');
await page.click('button[type="submit"]');
await page.waitForURL(/\/dashboard/);

await page.goto('http://localhost:4200/sales/orders');
await page.waitForSelector('text=Sales orders');
await page.click('button:has-text("New order")');
await page.waitForSelector('text=New sales order');

console.log('modal open. before clicking Add line:');
const addLineBtn = page.locator('button:has-text("Add line")');
console.log('  count:', await addLineBtn.count());
console.log('  visible:', await addLineBtn.first().isVisible());

await addLineBtn.first().click();
await page.waitForTimeout(500);

const selectsAfter = await page.locator('select').count();
console.log('selects after click:', selectsAfter);
const selectNames = await page.$$eval('select', s => s.map(el => el.name));
console.log('select names:', selectNames);
const lineRows = await page.locator('.line').count();
console.log('.line rows:', lineRows);

await page.screenshot({ path: 'debug-modal.png', fullPage: true });
await browser.close();
