import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
const spki = execSync("openssl x509 -in /etc/ssl/certs/hatch-egress-ca.pem -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | base64", { encoding: 'utf8' }).trim();
const browser = await chromium.launch({
  executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  proxy: { server: 'http://127.0.0.1:18082', bypass: 'localhost,127.0.0.1' },
  args: ['--no-sandbox', '--ignore-certificate-errors', `--ignore-certificate-errors-spki-list=${spki}`],
});
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR:', e.message.slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE-ERR:', m.text().slice(0, 300)); });
page.on('requestfailed', (r) => console.log('REQFAIL:', r.url().slice(0, 120), r.failure()?.errorText));
await page.goto('http://127.0.0.1:8282/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000);
console.log('me:', await page.evaluate(() => document.getElementById('me').textContent));
console.log('node:', await page.evaluate(() => document.getElementById('node').textContent));
console.log('inbox:', await page.evaluate(() => document.getElementById('inbox').textContent.slice(0, 200)));
console.log('onchain:', await page.evaluate(() => document.getElementById('onchain').textContent.slice(0, 200)));
await browser.close();
