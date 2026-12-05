/* TapeReceipt demo-video shoot — fresh 2x screenshots of the LIVE app.
 * Two Playwright contexts = buyer + seller, real exchange over TapeRelay:
 * quote -> accept -> deliver (with deliverable hash) -> confirm, then the
 * public Verify section with a tampered receipt.
 * Viewport 1920x1080, deviceScaleFactor=2. App served locally by server.mjs
 * on 127.0.0.1:8282 (localhost bypasses the egress proxy; the app's own
 * relay/RPC fetches go through the proxy).
 * Run: node demo-video/shoot.mjs  (from ~/workspace/okx-tapeout-hackathon)
 * Output: demo-video/shots/*.png + shoot-result.json
 */
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(DIR, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const APP_URL = 'http://127.0.0.1:8282/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DELIVERABLE_HASH = '0a5a5faa61aba7f20f7f5a9bd440f783fa2bd0a049fc4b24f42ce79a4d931cc9';

async function main() {
  const spki = execSync("openssl x509 -in /etc/ssl/certs/hatch-egress-ca.pem -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | base64", { encoding: 'utf8' }).trim();
  const browser = await chromium.launch({
    executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
    proxy: { server: 'http://127.0.0.1:18082', bypass: 'localhost,127.0.0.1' },
    args: ['--no-sandbox', '--ignore-certificate-errors', `--ignore-certificate-errors-spki-list=${spki}`],
  });
  const out = { appUrl: APP_URL, startedAt: new Date().toISOString(), errors: [], consoleErrors: [], failedRequests: [] };
  const mkPage = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => out.errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') out.consoleErrors.push(m.text().slice(0, 200)); });
    page.on('response', (r) => { if (r.status() >= 400) out.failedRequests.push(r.status() + ' ' + r.url().slice(0, 140)); });
    page.on('requestfailed', (r) => { out.failedRequests.push('FAILED ' + r.url().slice(0, 140) + ' ' + (r.failure()?.errorText || '')); });
    return page;
  };
  const waitIdentity = async (page) => {
    await page.waitForFunction(() => document.getElementById('me').textContent.startsWith('key:0x'), null, { timeout: 30000 });
    return page.evaluate(() => document.getElementById('me').textContent);
  };
  const waitInboxCount = async (page, n, timeoutMs = 90000) => {
    await page.waitForFunction((n) => document.querySelectorAll('#inbox .receipt-card, #inbox article, #inbox > div').length >= n, n, { timeout: timeoutMs });
  };
  const clickReply = async (page, label) => {
    await page.waitForFunction((l) => [...document.querySelectorAll('#inbox button')].some((b) => b.textContent.includes(l)), label, { timeout: 60000 });
    await page.evaluate((l) => { [...document.querySelectorAll('#inbox button')].find((b) => b.textContent.includes(l)).click(); }, label);
  };

  const buyer = await mkPage();
  const seller = await mkPage();
  buyer.on('dialog', (d) => d.accept(''));
  seller.on('dialog', (d) => d.accept(DELIVERABLE_HASH));

  const rb = await buyer.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  out.httpStatus = rb.status();
  const rs = await seller.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  out.sellerHttpStatus = rs.status();
  const buyerAddr = await waitIdentity(buyer);
  const sellerAddr = await waitIdentity(seller);
  out.buyer = buyerAddr.slice(0, 30) + '…';
  out.seller = sellerAddr.slice(0, 30) + '…';
  console.log('STEP identities ok');
  // Let both pages finish publishing their encryption keys before the
  // buyer tries fetchSelfKey(seller) — otherwise the send fails with
  // 'no-encryption-key' and the quote never goes out (race).
  await sleep(8000);
  console.log('STEP keys published (waited 8s)');
  await sleep(1500);
  await buyer.screenshot({ path: path.join(SHOTS, '01-hero.png') });

  // Buyer composes a quote to the seller.
  await buyer.fill('#to', sellerAddr);
  await buyer.fill('#task', 'Design a logo for TapeReceipt (wordmark + mark, SVG + PNG)');
  await buyer.fill('#amount', '25');
  await buyer.fill('#currency', 'USDC');
  await buyer.fill('#terms', 'Two revisions included. Commercial use.');
  await buyer.fill('#agentid', '10226');
  await buyer.screenshot({ path: path.join(SHOTS, '02-compose.png') });
  await buyer.click('#compose button[type="submit"], #compose button:not([type])');
  await sleep(3000);
  out.buyerMsg = await buyer.evaluate(() => document.getElementById('msg').textContent);
  console.log('STEP quote submitted, buyer msg:', out.buyerMsg.slice(0, 160));
  if (!/signed and sent/.test(out.buyerMsg)) {
    console.log('STEP quote send failed, retrying once after 8s');
    await sleep(8000);
    await buyer.click('#compose button[type="submit"], #compose button:not([type])');
    await sleep(3000);
    out.buyerMsgRetry = await buyer.evaluate(() => document.getElementById('msg').textContent);
    console.log('STEP quote retry msg:', out.buyerMsgRetry.slice(0, 160));
  }

  // Seller receives the quote and accepts.
  console.log('STEP waiting for seller inbox');
  await waitInboxCount(seller, 1);
  await seller.evaluate(() => window.scrollTo(0, document.querySelector('#inbox').offsetTop - 20));
  await sleep(800);
  await seller.screenshot({ path: path.join(SHOTS, '03-seller-quote.png') });
  await clickReply(seller, 'Reply: accept');
  console.log('STEP seller accepted');
  await sleep(2000);

  // Buyer sees the acceptance; the SELLER delivers (the deliver button
  // lives on the seller's own accept card — see app.mjs reply rule).
  await waitInboxCount(buyer, 2);
  console.log('STEP buyer saw accept');
  await clickReply(seller, 'Reply: deliver');
  console.log('STEP seller delivered');
  await sleep(2500);
  out.sellerMsgAfterDeliver = await seller.evaluate(() => document.getElementById('msg').textContent);
  console.log('STEP seller msg after deliver:', out.sellerMsgAfterDeliver.slice(0, 200));
  out.sellerInboxAfterDeliver = await seller.evaluate(() => document.querySelectorAll('#inbox > div').length);
  console.log('STEP seller inbox cards:', out.sellerInboxAfterDeliver);
  try {
    await waitInboxCount(buyer, 3);
  } catch (e) {
    out.buyerMsgAtFail = await buyer.evaluate(() => document.getElementById('msg').textContent);
    out.buyerInboxAtFail = await buyer.evaluate(() => document.getElementById('inbox').textContent.slice(0, 500));
    out.sellerMsgAtFail = await seller.evaluate(() => document.getElementById('msg').textContent);
    console.log('FAIL DUMP buyer msg:', out.buyerMsgAtFail.slice(0, 200));
    console.log('FAIL DUMP buyer inbox:', out.buyerInboxAtFail);
    console.log('FAIL DUMP seller msg:', out.sellerMsgAtFail.slice(0, 200));
    throw e;
  }
  await buyer.evaluate(() => window.scrollTo(0, document.querySelector('#inbox').offsetTop - 20));
  await sleep(800);
  await buyer.screenshot({ path: path.join(SHOTS, '04-buyer-delivered.png') });
  out.deliverableSeen = await buyer.evaluate(() => document.getElementById('inbox').textContent.includes('0a5a5faa61aba7f20f7f5a9bd440f783fa2bd0a049fc4b24f42ce79a4d931cc9'));

  // Buyer confirms; thread complete.
  await clickReply(buyer, 'Reply: confirm');
  console.log('STEP buyer confirmed');
  await sleep(2500);
  await waitInboxCount(seller, 4);
  await seller.evaluate(() => window.scrollTo(0, document.querySelector('#inbox').offsetTop - 20));
  await sleep(800);
  await seller.screenshot({ path: path.join(SHOTS, '05-thread-complete.png') });
  out.threadTypes = await seller.evaluate(() => [...document.querySelectorAll('#inbox')].map((e) => e.textContent).join(' ').match(/quote|accept|deliver|confirm/g));

  // Public Verify section: tampered receipt must fail.
  await buyer.evaluate(() => document.querySelector('#verify-form').scrollIntoView());
  await sleep(600);
  await buyer.click('#verify-demo');
  await sleep(400);
  await buyer.click('#verify-form button[type="submit"], #verify-form button:not([type])');
  await sleep(1200);
  out.verifyResult = await buyer.evaluate(() => document.getElementById('verify-result').textContent.slice(0, 300));
  await buyer.evaluate(() => document.querySelector('#verify-result').scrollIntoView({ block: 'center' }));
  await sleep(600);
  await buyer.screenshot({ path: path.join(SHOTS, '06-verify-tampered.png') });

  // Onchain panel (live X Layer reads).
  await buyer.evaluate(() => document.querySelector('#onchain').scrollIntoView({ block: 'center' }));
  await sleep(4000);
  out.onchainText = await buyer.evaluate(() => document.getElementById('onchain').textContent.slice(0, 300));
  await buyer.screenshot({ path: path.join(SHOTS, '07-onchain.png') });

  out.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(DIR, 'shoot-result.json'), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  await browser.close();

  const fail = [];
  if (out.httpStatus !== 200 || out.sellerHttpStatus !== 200) fail.push('HTTP != 200');
  if (!out.deliverableSeen) fail.push('deliverable hash not visible in buyer inbox');
  if (!out.verifyResult || !/fail|invalid|tamper/i.test(out.verifyResult)) fail.push('verify section did not show a failure for the tampered receipt: ' + out.verifyResult);
  if (!out.onchainText || /Reading X Layer|failed|unreachable/i.test(out.onchainText) && !/\d/.test(out.onchainText)) fail.push('onchain panel shows no live numbers: ' + out.onchainText);
  if (out.errors.length) fail.push('JS page errors: ' + JSON.stringify(out.errors));
  const firstPartyFails = out.failedRequests.filter((f) => f.includes('127.0.0.1:8282'));
  if (firstPartyFails.length) fail.push('first-party failed requests: ' + JSON.stringify(firstPartyFails));
  if (fail.length) { console.error('SHOOT FAIL: ' + fail.join('; ')); process.exit(1); }
  console.log('SHOOT: ALL PASS');
  process.exit(0);
}
main().catch((e) => { console.error('SHOOT ERROR:', e.message); process.exit(1); });
