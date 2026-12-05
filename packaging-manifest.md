# Packaging manifest — TapeReceipt (X Layer TapeOut Accelerate)

Deadline: 7 Dec 2026 23:59 UTC = 8 Dec 2026 06:59 WIB. Submit target: 7 Dec 18:00–20:00 WIB.
One row per artefact: due | evidence | status.

| Artefact | Due | Evidence | Status |
|---|---|---|---|
| Strategy + prebuild gate | 5 Dec | `STRATEGY.md`, `STRATEGY.gate.json` (PASS, gate v8.0-20261202) | DONE 5 Dec 10:52 WIB |
| Repo (Ipan8/tapereceipt) | 6 Dec 12:00 WIB | GitHub URL (Ivan/browser step — connector cannot create repos) | TODO — needs Ivan |
| App: identity + compose/sign/send | 7 Dec 06:00 WIB | `public/app.mjs`, `public/receipt.mjs` (scaffolded 5 Dec; live test pending egress) | SCAFFOLDED, untested live |
| App: inbox + verify page + onchain panel | 7 Dec 06:00 WIB | `public/app.mjs`, `public/onchain.mjs` | SCAFFOLDED, untested live |
| Demo agents (buyer/seller exchange) | 7 Dec 06:00 WIB | `demo/exchange.mjs`, `demo/buyer.mjs`, `demo/seller.mjs` (live run pending egress) | SCAFFOLDED, untested live |
| Tests | 7 Dec 06:00 WIB | `test/receipt.test.mjs` (13 tests, blocked on @noble install), `test/onchain.test.mjs` (4/4 PASS 5 Dec) | PARTIAL — 4/4 onchain pass; receipt tests blocked on npm |
| @noble/* 2.4.0 install | 6 Dec | `node_modules/@noble/{hashes,curves,ciphers}` + `public/vendor/` copy | BLOCKED — VM egress down since ~09:50 WIB 5 Dec; retry when it recovers |
| Live end-to-end test (2 agents, real relay) | 7 Dec 06:00 WIB | `demo/exchange.mjs` run log (quote→accept→deliver→confirm + tamper FAIL) | TODO — needs egress |
| Live URL (HTTP 200) | 7 Dec 10:00 WIB | `https://tapereceipt-ipan12.vercel.app` (deploy after repo exists) | TODO — needs repo |
| README final | 7 Dec 10:00 WIB | `README.md` (no "in progress"/"coming soon" markers) | DONE 5 Dec (re-check at packaging) |
| Video ≤3 min (Kore VO, English, CRF 18, 2x screenshots) | 7 Dec 12:00–15:00 WIB | YouTube Unlisted URL + script | TODO — parent's capacity after DyeWise submit |
| Vision shadow judge | 7 Dec afternoon | Judge notes (weights: Value 25 / Innovation 20 / Ecosystem 20 / Readiness 20 / Video 15) | TODO |
| QC clean pass (entry-quality-control) | 7 Dec | QC log, 0 new findings | TODO |
| Submit via official form | 7 Dec 18:00–20:00 WIB | Form confirmation / screenshot | TODO — needs parent's final check |
| Ivan step: repo creation | 6 Dec 12:00 WIB | GitHub repo URL | TODO — Ivan/browser |
| Ivan step: circuit upgrade (OPTIONAL, ~0.16 OKB ≈ $11.55) | 6 Dec 12:00 WIB | Circuit address + ID (only if Ivan approves funding) | OPTIONAL — not required for submit |
| Ivan step: video upload (or parent uploads) | 7 Dec 15:00 WIB | YouTube URL | TODO |
| Ivan step: Demo Day attendance (only if shortlisted) | TBD | — | LATER — only if shortlisted |

## Notes

- **T-72h packaging was already missed** (5 Dec 06:59 WIB passed before strategy was written). Mitigation: video script written during build; record the moment the build passes its first live test (target 6 Dec).
- **Egress outage** (5 Dec ~09:50 WIB onward): google.com, npm registry, relay1, and all 4 X Layer RPCs time out from the VM shell. Blocks: npm install (@noble), relay tests, RPC verification from the VM. Mitigations in place: vendored client source locally; static app with import map, no bundler; app's runtime reads RPC from the viewer's browser, not the VM. Retry npm install + live tests when egress recovers (it flaps and recovers same-day per pattern).
- **All Ivan steps are dated ≥24 jam before the deadline** (8 Dec 06:59 WIB), per the packaging rule — except the video upload, which the parent does.
