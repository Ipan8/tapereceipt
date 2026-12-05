// TapeReceipt demo — seller agent (two-process mode).
// Usage:
//   1. node demo/seller.mjs          (writes demo/.seller-address, waits)
//   2. node demo/buyer.mjs           (reads it, runs the buyer side)
// The seller waits for a quote, accepts, delivers with a deliverable
// hash, then waits for confirmation. Exits non-zero on any failure.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { makeAgent, sendReceipt, waitForReceipt } from './lib.mjs';

const MY_ADDR_FILE = new URL('./.seller-address', import.meta.url);
const BUYER_ADDR_FILE = new URL('./.buyer-address', import.meta.url);

async function waitForFile(path, timeoutMs = 180000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try { return readFileSync(path, 'utf8').trim(); } catch { await new Promise((r) => setTimeout(r, 2000)); }
  }
  throw new Error(`timed out waiting for ${path}`);
}

async function main() {
  const seller = await makeAgent('seller');
  writeFileSync(MY_ADDR_FILE, seller.account);
  console.log('[seller] waiting for a quote…');
  const quote = await waitForReceipt(seller, (r) => r.type === 'quote');
  const buyerAddress = quote.from;
  writeFileSync(BUYER_ADDR_FILE, buyerAddress);
  await sendReceipt(seller, {
    type: 'accept', thread: quote.thread, to: buyerAddress,
    task: quote.task, amount: quote.amount, currency: quote.currency,
    deadline: quote.deadline, terms: quote.terms, agentId: quote.agentId,
  });
  // "Work" happens here — in the demo, the deliverable is fixed content.
  const deliverable = createHash('sha256').update('TapeReceipt logo — final PNG bytes (demo)', 'utf8').digest('hex');
  await sendReceipt(seller, {
    type: 'deliver', thread: quote.thread, to: buyerAddress,
    task: quote.task, deliverable, amount: quote.amount, currency: quote.currency,
    deadline: quote.deadline, terms: quote.terms, agentId: quote.agentId,
  });
  await waitForReceipt(seller, (r) => r.thread === quote.thread && r.type === 'confirm');
  console.log('[seller] exchange complete — buyer confirmed.');
}

main().catch((e) => { console.error('SELLER FAILED:', e.message); process.exit(1); });
