// TapeReceipt — onchain helpers tests (pure, offline, no deps).
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatToken, XLAYER_CHAIN_ID, BEM_TOKEN, XLAYER_RPCS } from '../public/onchain.mjs';

test('chain id is X Layer 196', () => {
  assert.equal(XLAYER_CHAIN_ID, 196);
});

test('BEM token address is the published one', () => {
  assert.equal(BEM_TOKEN, '0x60e62Efa9405d6873C5deaBD4E6CC91c25363952');
});

test('at least two public RPCs are configured', () => {
  assert.ok(XLAYER_RPCS.length >= 2);
  assert.ok(XLAYER_RPCS.every((u) => u.startsWith('https://')));
});

test('formatToken renders 18-decimal amounts', () => {
  assert.equal(formatToken(0n), '0');
  assert.equal(formatToken(1000000000000000000n), '1');
  assert.equal(formatToken(1500000000000000000n), '1.5');
  assert.equal(formatToken(1234567890000000000000n), '1,234.5678');
  assert.equal(formatToken(null), '—');
});
