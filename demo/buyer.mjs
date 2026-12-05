// TapeReceipt demo — buyer agent (two-process mode).
// Usage:
//   1. node demo/seller.mjs          (writes demo/.seller-address)
//   2. node demo/buyer.mjs           (reads it, runs the buyer side)
// The buyer quotes, waits for accept + deliver, verifies the
// deliverable hash, then confirms. Exits non-zero on any failure.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { makeAgent, sendReceipt, waitForReceipt } from './lib.mjs';

const ADDR_FILE = new URL('./.seller-address', import.meta.url);
const MY_ADDR_FILE = new URL('./.buyer-address', import.meta.url);

async function waitForFile(path, timeoutMs = 120000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try { return readFileSync(path, 'utf8').trim(); } catch { await new Promise((r) => setTimeout(r, 2000)); }
  }
  throw new Error(`timed out waiting for ${path}`);
}

async function main() {
  const sellerAddress = await waitForFile(ADDR_FILE);
  const buyer = await makeAgent('buyer');
  writeFileSync(MY_ADDR_FILE, buyer.account);
  console.log(`[buyer] seller is ${sellerAddress}`);

  const quote = await sendReceipt(buyer, {
    type: 'quote', to: sellerAddress,
    task: 'Design a logo for TapeReceipt (wordmark + mark, SVG + PNG)',
    amount: '25', currency: 'USDC',
    deadline: Math.floor(Date.now() / 1000) + 3 * 24 * 3600,
    terms: 'Two revisions included. Commercial use.',
    agentId: '10226',
  });
  await waitForReceipt(buyer, (r) => r.thread === quote.thread && r.type === 'accept');
  const deliver = await waitForReceipt(buyer, (r) => r.thread === quote.thread && r.type === 'deliver');
  const expected = createHash('sha256').update('TapeReceipt logo — final PNG bytes (demo)', 'utf8').digest('hex');
  console.log(`[buyer] deliverable hash on receipt: ${deliver.deliverable}`);
  console.log(`[buyer] deliverable hash expected:   ${expected}`);
  if (deliver.deliverable !== expected) throw new Error('deliverable hash mismatch!');
  await sendReceipt(buyer, {
    type: 'confirm', thread: quote.thread, to: sellerAddress,
    task: quote.task, deliverable: deliver.deliverable, amount: quote.amount,
    currency: quote.currency, deadline: quote.deadline, terms: quote.terms, agentId: quote.agentId,
  });
  console.log('[buyer] exchange complete — confirmed.');
}

main().catch((e) => { console.error('BUYER FAILED:', e.message); process.exit(1); });
