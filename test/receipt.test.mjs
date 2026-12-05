// TapeReceipt — receipt sign/verify + lifecycle tests.
// OFFLINE: no network, no relay. Runs with `node --test test/`.
// Needs @noble/* 2.4.0 installed (npm install — blocked while VM
// egress is down; retry when it recovers).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReceipt, signReceipt, verifyReceipt, receiptId, receiptBytes,
  isLegalReply, summarize, RECEIPT_MAX_BYTES, newPrivateKey,
} from '../public/receipt.mjs';
import { newSelfIdentity } from '../public/TapeRelay/client/src/selfmsg.mjs';

const NODE = 'relay1.taperelay.com:4246';

function twoIdentities() {
  const a = newSelfIdentity({ host: NODE });
  const b = newSelfIdentity({ host: NODE });
  return { a, b };
}

function quote(a, b, over = {}) {
  return buildReceipt({
    type: 'quote', from: a.account, to: b.account,
    task: 'Design a logo', amount: '25', currency: 'USDC',
    deadline: 1796500000, terms: 'Two revisions.', agentId: '10226',
    createdAt: 1764900000, ...over,
  });
}

test('sign + verify round-trip passes', () => {
  const { a, b } = twoIdentities();
  const signed = signReceipt(a.privateKey, quote(a, b));
  const v = verifyReceipt(signed);
  assert.equal(v.ok, true, v.reason);
  assert.equal(v.receipt.id, signed.id);
  assert.equal(v.receipt.thread, signed.id, 'first receipt opens its own thread');
});

test('receipt id is stable and content-addressed', () => {
  const { a, b } = twoIdentities();
  const r1 = quote(a, b);
  const r2 = quote(a, b);
  assert.equal(r1.id, r2.id, 'same content -> same id');
  assert.notEqual(r1.id, quote(a, b, { amount: '26' }).id, 'different content -> different id');
  assert.match(r1.id, /^tr_[0-9a-f]{16}$/);
});

test('tampering with amount fails verification', () => {
  const { a, b } = twoIdentities();
  const signed = signReceipt(a.privateKey, quote(a, b));
  const tampered = { ...signed, amount: '2500' };
  const v = verifyReceipt(tampered);
  assert.equal(v.ok, false);
  assert.equal(v.reason, 'id-mismatch', 'content change breaks the content-addressed id first');
});

test('tampering with task fails verification', () => {
  const { a, b } = twoIdentities();
  const signed = signReceipt(a.privateKey, quote(a, b));
  const v = verifyReceipt({ ...signed, task: 'Design a logo AND transfer the wallet' });
  assert.equal(v.ok, false);
});

test('a signature from another key fails verification', () => {
  const { a, b } = twoIdentities();
  const c = newSelfIdentity({ host: NODE });
  // Sign the same content with C's key but claim it is from A.
  const r = quote(a, b);
  const forged = { ...r, sig: signReceipt(c.privateKey, { ...r, from: c.account }).sig };
  const v = verifyReceipt(forged);
  assert.equal(v.ok, false);
  assert.equal(v.reason, 'bad-signature');
});

test('signing with a key that does not match the sender throws', () => {
  const { a, b } = twoIdentities();
  const c = newSelfIdentity({ host: NODE });
  assert.throws(() => signReceipt(c.privateKey, quote(a, b)), /does not match/);
});

test('verify rejects non-receipts and bad versions', () => {
  assert.equal(verifyReceipt(null).ok, false);
  assert.equal(verifyReceipt('hello').ok, false);
  assert.equal(verifyReceipt({ kind: 'receipt', v: 99 }).ok, false);
  assert.equal(verifyReceipt(JSON.stringify({ kind: 'receipt' })).ok, false);
});

test('verify accepts JSON text (Verify page input)', () => {
  const { a, b } = twoIdentities();
  const signed = signReceipt(a.privateKey, quote(a, b));
  const v = verifyReceipt(JSON.stringify(signed));
  assert.equal(v.ok, true, v.reason);
});

test('signed receipt fits the TapeRelay notice budget', () => {
  const { a, b } = twoIdentities();
  const signed = signReceipt(a.privateKey, quote(a, b));
  assert.ok(receiptBytes(signed) < RECEIPT_MAX_BYTES, `${receiptBytes(signed)} bytes`);
  // A maximal receipt (280-char task + 280-char terms) must still fit.
  const big = signReceipt(a.privateKey, quote(a, b, { task: 'x'.repeat(280), terms: 'y'.repeat(280) }));
  assert.ok(receiptBytes(big) <= RECEIPT_MAX_BYTES, `${receiptBytes(big)} bytes`);
});

test('lifecycle: quote -> accept -> deliver -> confirm is legal', () => {
  const { a, b } = twoIdentities();
  const q = signReceipt(a.privateKey, quote(a, b));
  const acc = signReceipt(b.privateKey, buildReceipt({
    type: 'accept', thread: q.thread, from: b.account, to: a.account,
    task: q.task, amount: q.amount, currency: q.currency,
    deadline: q.deadline, terms: q.terms, agentId: q.agentId, createdAt: 1764900001,
  }));
  const del = signReceipt(b.privateKey, buildReceipt({
    type: 'deliver', thread: q.thread, from: b.account, to: a.account,
    task: q.task, deliverable: '0'.repeat(64), amount: q.amount, currency: q.currency,
    deadline: q.deadline, terms: q.terms, agentId: q.agentId, createdAt: 1764900002,
  }));
  const con = signReceipt(a.privateKey, buildReceipt({
    type: 'confirm', thread: q.thread, from: a.account, to: b.account,
    task: q.task, deliverable: '0'.repeat(64), amount: q.amount, currency: q.currency,
    deadline: q.deadline, terms: q.terms, agentId: q.agentId, createdAt: 1764900003,
  }));
  assert.equal(isLegalReply(q, acc), true);
  assert.equal(isLegalReply(acc, del), true);
  assert.equal(isLegalReply(del, con), true);
  assert.equal(isLegalReply(q, del), false, 'cannot skip accept');
  assert.equal(isLegalReply(con, acc), false, 'confirmed thread is closed');
  assert.equal(verifyReceipt(acc).ok, true);
  assert.equal(verifyReceipt(del).ok, true);
  assert.equal(verifyReceipt(con).ok, true);
});

test('dispute is legal from any live state, then closes the thread', () => {
  const { a, b } = twoIdentities();
  const q = signReceipt(a.privateKey, quote(a, b));
  const dis = signReceipt(b.privateKey, buildReceipt({
    type: 'dispute', thread: q.thread, from: b.account, to: a.account,
    task: q.task, amount: q.amount, currency: q.currency,
    deadline: q.deadline, terms: 'Never delivered.', agentId: q.agentId, createdAt: 1764900001,
  }));
  assert.equal(isLegalReply(q, dis), true);
  assert.equal(isLegalReply(dis, dis), false);
  assert.equal(verifyReceipt(dis).ok, true);
});

test('summarize is human-readable', () => {
  const { a, b } = twoIdentities();
  const s = summarize(signReceipt(a.privateKey, quote(a, b)));
  assert.match(s, /\[quote\] Design a logo — 25 USDC/);
});

test('fresh keys are distinct identities', () => {
  const k1 = newPrivateKey();
  const k2 = newPrivateKey();
  assert.notDeepEqual(k1, k2);
});
