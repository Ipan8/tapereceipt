// TapeReceipt — signed receipts for AI-agent work.
// A receipt is a small JSON object carried in a TapeRelay self-notice
// (plaintext budget ~2,870 bytes, sealed body max 4 KiB). The receipt
// carries its OWN signature so any third party can verify it offline:
//   sig = ECDSA-secp256k1 over sha256(canonical JSON without "sig")
// The signer must be the address inside the sender's TapeRelay identity
// (key:0x<address>@host) — so verification needs no chain read, no
// server, and no trust in either party. Tamper with one byte and the
// recovered signer no longer matches the sender.
//
// Signing primitives come from the official TapeRelay client library
// (MIT, vendored under public/TapeRelay/client/src/core.mjs):
// signDigest / recover / sha256Hex / fromHex / utf8 / hex / sameAddr.
import {
  signDigest, recover, sha256Hex, fromHex, utf8, sameAddr,
  isSelfAccount, selfKeyOf, newPrivateKey, addressOf,
} from './TapeRelay/client/src/core.mjs';

export const RECEIPT_VERSION = 1;
export const RECEIPT_TYPES = ['quote', 'accept', 'deliver', 'confirm', 'dispute'];
export const NEXT_TYPE = { quote: 'accept', accept: 'deliver', deliver: 'confirm' };
// A dispute can be raised from any live state; confirm closes the thread.
export const TERMINAL_TYPES = ['confirm', 'dispute'];

/** Plaintext budget of a TapeRelay self-notice (sealed body 4 KiB). */
export const RECEIPT_MAX_BYTES = 2870;

/**
 * Build a receipt object in FIXED key order. Key order matters: the
 * canonical form is JSON.stringify of this exact object (minus "sig").
 * Never add keys, never reorder — old signatures must keep verifying.
 */
export function buildReceipt(fields) {
  const {
    type, thread = null, from, to, task, deliverable = null,
    amount = null, currency = null, deadline = null, terms = '',
    agentId = null, createdAt = Math.floor(Date.now() / 1000),
  } = fields;
  if (!RECEIPT_TYPES.includes(type)) throw new Error(`bad receipt type: ${type}`);
  if (!isSelfAccount(from)) throw new Error(`bad sender identity: ${from}`);
  if (!isSelfAccount(to)) throw new Error(`bad recipient identity: ${to}`);
  if (typeof task !== 'string' || !task.trim()) throw new Error('task is required');
  if (task.length > 280) throw new Error('task too long (max 280 chars)');
  if (terms.length > 280) throw new Error('terms too long (max 280 chars)');
  const receipt = {
    v: RECEIPT_VERSION,
    kind: 'receipt',
    type,
    id: null, // filled below (content-addressed)
    thread: thread ?? null,
    from,
    to,
    task: task.trim(),
    deliverable,
    amount: amount === null ? null : String(amount),
    currency,
    deadline: deadline === null ? null : Number(deadline),
    terms: terms.trim(),
    agentId: agentId === null ? null : String(agentId),
    createdAt: Number(createdAt),
    sig: null, // filled by signReceipt
  };
  receipt.id = receiptId(receipt);
  if (receipt.thread === null) receipt.thread = receipt.id; // first receipt opens the thread
  return receipt;
}

/**
 * Content hash: sha256 over the receipt's CONTENT fields only (no id,
 * no thread, no sig). The id is derived from this hash, so computing
 * the id never depends on itself — no circularity when the first
 * receipt's thread is set to its own id.
 */
export function contentHash(receipt) {
  const content = {
    v: receipt.v, kind: receipt.kind, type: receipt.type,
    from: receipt.from, to: receipt.to, task: receipt.task,
    deliverable: receipt.deliverable, amount: receipt.amount,
    currency: receipt.currency, deadline: receipt.deadline,
    terms: receipt.terms, agentId: receipt.agentId,
    createdAt: receipt.createdAt,
  };
  return sha256Hex(utf8(JSON.stringify(content)));
}

/** Canonical JSON: the receipt without its signature, fixed key order. */
export function canonical(receipt) {
  const { sig, ...rest } = receipt;
  return JSON.stringify(rest);
}

/** Content-addressed id: tr_ + first 16 hex of the content hash. */
export function receiptId(receipt) {
  return `tr_${contentHash(receipt).slice(0, 16)}`;
}

/** Byte size of the signed receipt as it travels inside a notice. */
export function receiptBytes(receipt) {
  return utf8(JSON.stringify(receipt)).length;
}

/** Sign a receipt with the sender's TapeRelay identity private key. */
export function signReceipt(privateKey, receipt) {
  const address = addressOf(privateKey).toLowerCase();
  if (!sameAddr(address, selfKeyOf(receipt.from))) {
    throw new Error('signing key does not match receipt sender');
  }
  const digest = fromHex(sha256Hex(utf8(canonical(receipt))));
  // signDigest returns the "0x" + 130-hex string itself (r || s || v,
  // v = 27/28, low-s — TapeRelay §8.6). Do NOT hex() it again.
  const sig = signDigest(privateKey, digest);
  const signed = { ...receipt, sig };
  if (receiptBytes(signed) > RECEIPT_MAX_BYTES) {
    throw new Error(`receipt too large for a TapeRelay notice (${receiptBytes(signed)} > ${RECEIPT_MAX_BYTES} bytes)`);
  }
  return signed;
}

/**
 * Verify a receipt offline. Returns { ok: true, receipt } or
 * { ok: false, reason, receipt }. Checks, in order: shape, version,
 * type, identities, size, signature (recovered signer == sender).
 */
export function verifyReceipt(input) {
  const receipt = typeof input === 'string' ? safeParse(input) : input;
  if (!receipt || typeof receipt !== 'object') return { ok: false, reason: 'not-a-receipt', receipt: null };
  if (receipt.kind !== 'receipt' || receipt.v !== RECEIPT_VERSION) return { ok: false, reason: 'bad-version', receipt };
  if (!RECEIPT_TYPES.includes(receipt.type)) return { ok: false, reason: 'bad-type', receipt };
  if (!isSelfAccount(receipt.from) || !isSelfAccount(receipt.to)) return { ok: false, reason: 'bad-identity', receipt };
  // Signature must be the protocol form: 0x + 130 lowercase hex
  // (65 bytes r || s || v, v = 27/28, low-s — TapeRelay §8.6).
  if (typeof receipt.sig !== 'string' || !/^0x[0-9a-f]{130}$/.test(receipt.sig)) {
    return { ok: false, reason: 'bad-signature-format', receipt };
  }
  // The id must match the content (catches edits that keep a valid sig
  // only if the signer re-signed — an edited receipt keeps its old id).
  if (receipt.id !== receiptId(receipt)) return { ok: false, reason: 'id-mismatch', receipt };
  let signer = null;
  try {
    const digest = fromHex(sha256Hex(utf8(canonical(receipt))));
    signer = recover(digest, receipt.sig);
  } catch { signer = null; }
  if (!signer || !sameAddr(signer, selfKeyOf(receipt.from))) {
    return { ok: false, reason: 'bad-signature', receipt };
  }
  return { ok: true, receipt };
}

/** Parse pasted JSON without throwing (Verify page input). */
export function safeParse(text) {
  try { return JSON.parse(text); } catch { return null; }
}

/** Is `reply` a legal follow-up to `prev` in the same thread? */
export function isLegalReply(prev, reply) {
  if (!prev || !reply) return false;
  if (prev.thread !== reply.thread) return false;
  if (reply.type === 'dispute') return !TERMINAL_TYPES.includes(prev.type);
  if (prev.type === 'dispute' || prev.type === 'confirm') return false;
  return NEXT_TYPE[prev.type] === reply.type;
}

/** Human-readable one-liner for a receipt (inbox rows, demo logs). */
export function summarize(receipt) {
  const price = receipt.amount ? `${receipt.amount} ${receipt.currency ?? ''}`.trim() : 'no price';
  return `[${receipt.type}] ${receipt.task} — ${price} — ${receipt.from.slice(4, 12)}… → ${receipt.to.slice(4, 12)}…`;
}

/** A fresh identity private key (for tests / demo agents). */
export { newPrivateKey };
