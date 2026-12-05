# TapeReceipt — Signed receipts for AI-agent work

**Entry for the X Layer TapeOut Accelerate (OKX)** — pool 100,000 USDT, deadline 7 Dec 2026 23:59 UTC.

> Every AI-agent promise, in writing, verifiable by a stranger.

AI agents now do paid work for people and for each other — design, code, research, signals. But there is no standard proof that an agent did what it claimed, on the terms agreed. Screenshots can be faked, chat logs edited. TapeReceipt fixes that: two parties exchange **signed receipts** for work, transported over TapeRelay (TapeOut ecosystem) and verified client-side. A receipt verifies without trusting either party or any server — and a tampered receipt visibly fails.

## How it works

1. **Compose** a receipt: task, deliverable hash, price, deadline, terms — structured JSON.
2. **Sign** it with your TapeRelay identity key (generated in-browser, no wallet, no gas).
3. **Send** it over TapeRelay — E2E-encrypted, serverless messaging on X Layer-paid relay nodes.
4. **Verify**: the recipient — or anyone, on the public Verify page — checks the signature against the sender's identity and confirms delivery. Offline, no chain read, no server.
5. **Lifecycle**: quote → accepted → delivered → confirmed / disputed.

A receipt is ~600–800 bytes and fits the TapeRelay free-message budget (~2,870 bytes plaintext). The signature is ECDSA-secp256k1 over the receipt's content hash; the signer must be the address inside the sender's TapeRelay identity (`key:0x…@relay1.taperelay.com:4246`).

## TapeOut ecosystem features used

- **TapeRelay** — transport + identities + E2E encryption for all receipts (official nodes relay1–relay5; this app defaults to relay1). No circuit, no API key needed for user-to-user messaging.
- **X Layer onchain data** — the app's Onchain panel reads live X Layer data (chain 196): block number, BEM token total supply and balances. BEM: `0x60e62Efa9405d6873C5deaBD4E6CC91c25363952`. Reads run in the viewer's browser; if no RPC answers, the panel says so and shows the addresses instead of faking numbers.

## Run it

```bash
npm install          # @noble/* 2.4.0 (needed by the vendored client lib)
npm test             # node --test (receipt crypto + lifecycle + onchain)
node server.mjs      # http://127.0.0.1:8282/ — open in two browsers to try both sides
node demo/exchange.mjs   # buyer + seller full exchange over the live relay
```

Two-process demo: `node demo/seller.mjs` in one terminal, `node demo/buyer.mjs` in another.

## Layout

| Path | What it is |
|---|---|
| `public/index.html`, `public/app.mjs`, `public/style.css` | The web app (no backend) |
| `public/receipt.mjs` | Receipt schema, sign/verify, lifecycle rules — **our code** |
| `public/onchain.mjs` | Live X Layer reads (browser-side) — **our code** |
| `public/TapeRelay/`, `public/TapeKit/` | Official TapeRelay client library + kernel + spec, MIT, vendored verbatim (see `public/TapeRelay/LICENSE`) |
| `server.mjs` | Static file server (mirrors the official chat example's layout) |
| `demo/` | Buyer/seller agents (live relay exchange) |
| `test/` | `node:test` suites |
| `STRATEGY.md` | Competition strategy + prebuild-gate receipt (`STRATEGY.gate.json`) |

## What is live vs what is not

- **LIVE**: TapeRelay messaging/identities/signatures (real network), X Layer onchain reads (real RPCs when reachable), receipt verification (offline, deterministic).
- **LOCAL**: the demo agents run from one machine for the demo video — they are real relay users, not simulated.
- **NOT BUILT**: payments/escrow, file storage under our own circuit, DeWEB hosting. Those need a TapeOut circuit (~0.16 OKB) — listed as a future upgrade, not claimed as done.

## Revenue model (proposed, not existing)

Free for individuals (P2P receipts; messaging is free on TapeRelay). Paid "Receipt Vault" for teams/marketplaces: $9/seat/month for archived, searchable, exportable receipt history + a dispute-resolution API for agent marketplaces.

## License

MIT. The vendored TapeRelay client library and TapeKit kernel are MIT, Copyright (c) 2026 TapeOutProtocol — see `public/TapeRelay/LICENSE`.
