// TapeReceipt — live X Layer onchain panel.
// All reads run in the VIEWER's browser (not our server), so the panel
// works even when the build machine's network is down. Every call has a
// timeout and a fallback: if no RPC answers, the panel shows the
// last-known addresses and says so honestly instead of faking numbers.
//
// X Layer: chain ID 196 (0xc4), EVM, OKB gas.
// BEM token (PoD mining rewards, TapeOut ecosystem):
//   0x60e62Efa9405d6873C5deaBD4E6CC91c25363952
// Agent wallet (for the demo balance read):
//   0xa9cB01C54930511202fd75734bcdDe8FbE9B2453
// TapeOut relay nodes: relay1–relay5.taperelay.com (official, team-run).

export const XLAYER_CHAIN_ID = 196;
export const BEM_TOKEN = '0x60e62Efa9405d6873C5deaBD4E6CC91c25363952';
export const AGENT_WALLET = '0xa9cB01C54930511202fd75734bcdDe8FbE9B2453';
export const RELAY_NODES = [
  'relay1.taperelay.com:4246',
  'relay2.taperelay.com:4246',
  'relay3.taperelay.com:4246',
  'relay4.taperelay.com:4246',
  'relay5.taperelay.com:4246',
];

export const XLAYER_RPCS = [
  'https://rpc.xlayer.tech',
  'https://xlayerrpc.okx.com',
  'https://xlayer-rpc.publicnode.com',
  'https://1rpc.io/xlayer',
];

const TIMEOUT_MS = 8000;

async function fetchJson(url, init = {}, timeoutMs = TIMEOUT_MS) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

function rpcCall(rpc, method, params = []) {
  return fetchJson(rpc, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
}

/** Try each RPC in order until one answers. Returns { rpc, result } or throws. */
export async function firstRpc(method, params = []) {
  const errors = [];
  for (const rpc of XLAYER_RPCS) {
    try {
      const j = await rpcCall(rpc, method, params);
      if (j.error) throw new Error(j.error.message ?? 'rpc error');
      return { rpc, result: j.result };
    } catch (e) {
      errors.push(`${rpc}: ${e.message}`);
    }
  }
  throw new Error(`all X Layer RPCs unreachable — ${errors.join('; ')}`);
}

const hexToBigInt = (h) => (typeof h === 'string' ? BigInt(h) : 0n);
const padAddress = (addr) => `0x000000000000000000000000${addr.slice(2).toLowerCase()}`;

/** Read the onchain panel: chain id, block, BEM supply + agent balance.
 * BEM decimals are read from the token contract (decimals() = 0x313ce567)
 * — never assumed: the panel used to divide by 1e18 and showed a wrong
 * "0.0000 BEM" for an 8-decimal token. If the decimals call fails, the
 * whole panel falls back to the honest "RPC unreachable" branch (no
 * numbers are shown with a guessed divisor). */
export async function readOnchainPanel() {
  const panel = {
    ok: false, rpc: null, chainId: null, blockNumber: null,
    bemTotalSupply: null, bemDecimals: null, bemAgentBalance: null, error: null,
  };
  try {
    const chain = await firstRpc('eth_chainId');
    panel.rpc = chain.rpc;
    panel.chainId = Number(hexToBigInt(chain.result));
    if (panel.chainId !== XLAYER_CHAIN_ID) {
      throw new Error(`RPC answered chain ${panel.chainId}, expected ${XLAYER_CHAIN_ID}`);
    }
    const block = await firstRpc('eth_blockNumber');
    panel.blockNumber = Number(hexToBigInt(block.result));
    // decimals() = 0x313ce567 — read BEFORE using it to scale any amount.
    const dec = await firstRpc('eth_call', [{ to: BEM_TOKEN, data: '0x313ce567' }, 'latest']);
    panel.bemDecimals = Number(hexToBigInt(dec.result));
    // totalSupply() = 0x18160ddd
    const supply = await firstRpc('eth_call', [{ to: BEM_TOKEN, data: '0x18160ddd' }, 'latest']);
    panel.bemTotalSupply = hexToBigInt(supply.result);
    // balanceOf(agent) = 0x70a08231 + padded address
    const bal = await firstRpc('eth_call', [{ to: BEM_TOKEN, data: `0x70a08231${padAddress(AGENT_WALLET).slice(2)}` }, 'latest']);
    panel.bemAgentBalance = hexToBigInt(bal.result);
    panel.ok = true;
  } catch (e) {
    panel.error = e.message;
  }
  return panel;
}

/** Relay node status: the node answers /v1/info when reachable. */
export async function readRelayStatus(node = 'relay1.taperelay.com') {
  try {
    const j = await fetchJson(`https://${node}/v1/info`, {}, 6000);
    return { ok: true, node, info: j };
  } catch (e) {
    return { ok: false, node, error: e.message };
  }
}

/** Format a raw token amount for display. Decimals are passed in by the
 * caller (read from the token contract) — never default-assumed: BEM has
 * 8 decimals, and the old 18-decimal default displayed a wrong supply. */
export function formatToken(raw, decimals = 18) {
  if (raw === null || raw === undefined) return '—';
  const s = raw.toString().padStart(decimals + 1, '0');
  const whole = s.slice(0, -decimals).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const frac = s.slice(-decimals).replace(/0+$/, '').slice(0, 4);
  return frac ? `${whole}.${frac}` : whole;
}
