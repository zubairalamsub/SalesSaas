import { chromium } from 'playwright';
import fs from 'fs';

const log = [];
const P = (...a) => { log.push(a.join(' ')); };

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
page.on('pageerror', e => P('[pageerror]', e.message));
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') P('[console]', m.type(), m.text()); });
page.on('response', r => { if (r.status() >= 400) P(`[${r.status()}]`, r.request().method(), r.url()); });

try {
  await page.goto('http://localhost:4200/login');
  await page.fill('input[name="email"]', 'owner@acme.test');
  await page.fill('input[name="password"]', 'Demo1234!');
  await page.fill('input[name="subdomain"]', 'acme');
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/dashboard/);
  await page.goto('http://localhost:4200/admin/settings');
  await page.waitForTimeout(3000);
  P('h1:', JSON.stringify(await page.locator('h1').allInnerTexts()));
  P('side-nav count:', await page.locator('.side-nav').count());
  P('side-nav a count:', await page.locator('.side-nav a').count());
  P('cards count:', await page.locator('.card').count());
  P('buttons on page:', JSON.stringify(await page.locator('button').allInnerTexts()));
  P('url:', page.url());
  const bodyHtml = await page.locator('body').innerHTML();
  fs.writeFileSync('debug-settings.html', bodyHtml);
  P('body html size:', bodyHtml.length);
} finally {
  fs.writeFileSync('debug-settings.log', log.join('\n'));
  await browser.close();
}
