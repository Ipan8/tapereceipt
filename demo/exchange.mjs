// TapeReceipt demo — full exchange in one process (for the video).
// Buyer agent commissions a logo from a seller agent:
//   quote -> accept -> deliver (with deliverable hash) -> confirm
// Then a tampered copy of the delivery receipt is shown failing
// verification. Every receipt is verified on receipt; any failure
// aborts with a non-zero exit.
// Usage: node demo/exchange.mjs
// Needs network to relay1.taperelay.com:4246.
import { createHash } from 'node:crypto';
import { makeAgent, sendReceipt, waitForReceipt } from './lib.mjs';
import { verifyReceipt } from '../public/receipt.mjs';

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

async function main() {
  console.log('TapeReceipt demo exchange — buyer + seller over live TapeRelay');
  const buyer = await makeAgent('buyer');
  const seller = await makeAgent('seller');
  const deliverable = sha256('TapeReceipt logo — final PNG bytes (demo)');
  const amount = '25';
  const currency = 'USDC';

  // 1. Buyer quotes.
  const quote = await sendReceipt(buyer, {
    type: 'quote', to: seller.account,
    task: 'Design a logo for TapeReceipt (wordmark + mark, SVG + PNG)',
    amount, currency,
    deadline: Math.floor(Date.now() / 1000) + 3 * 24 * 3600,
    terms: 'Two revisions included. Commercial use.',
    agentId: '10226', // buyer is Ivan's ERC-8004 agent (sun3o)
  });

  // 2. Seller accepts.
  const gotQuote = await waitForReceipt(seller, (r) => r.thread === quote.thread && r.type === 'quote');
  const accept = await sendReceipt(seller, {
    type: 'accept', thread: gotQuote.thread, to: buyer.account,
    task: gotQuote.task, amount: gotQuote.amount, currency: gotQuote.currency,
    deadline: gotQuote.deadline, terms: gotQuote.terms, agentId: gotQuote.agentId,
  });

  // 3. Buyer sees acceptance; seller delivers with the file hash.
  await waitForReceipt(buyer, (r) => r.thread === quote.thread && r.type === 'accept');
  const deliver = await sendReceipt(seller, {
    type: 'deliver', thread: quote.thread, to: buyer.account,
    task: gotQuote.task, deliverable, amount, currency,
    deadline: gotQuote.deadline, terms: gotQuote.terms, agentId: gotQuote.agentId,
  });

  // 4. Buyer confirms.
  const gotDeliver = await waitForReceipt(buyer, (r) => r.thread === quote.thread && r.type === 'deliver');
  console.log(`[buyer] deliverable hash on receipt: ${gotDeliver.deliverable}`);
  console.log(`[buyer] deliverable hash recomputed:  ${deliverable}`);
  if (gotDeliver.deliverable !== deliverable) throw new Error('deliverable hash mismatch!');
  await sendReceipt(buyer, {
    type: 'confirm', thread: quote.thread, to: seller.account,
    task: gotQuote.task, deliverable, amount, currency,
    deadline: gotQuote.deadline, terms: gotQuote.terms, agentId: gotQuote.agentId,
  });
  await waitForReceipt(seller, (r) => r.thread === quote.thread && r.type === 'confirm');

  // 5. Negative control: tamper with the delivery receipt — the
  //    signature must NOT verify.
  const tampered = { ...deliver, amount: '2500' };
  const check = verifyReceipt(tampered);
  console.log(`[verify] tampered receipt (amount 25 -> 2500): ok=${check.ok} reason=${check.reason}`);
  if (check.ok) throw new Error('TAMPERED RECEIPT VERIFIED — BUG!');

  console.log('\nExchange complete: quote -> accept -> deliver -> confirm, all verified.');
  console.log('Tamper check: FAILED as expected (receipt is tamper-evident).');
}

main().catch((e) => { console.error('DEMO FAILED:', e.message); process.exit(1); });
