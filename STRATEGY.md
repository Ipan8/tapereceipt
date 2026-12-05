# STRATEGY — TapeReceipt: Signed Receipts for AI-Agent Work on TapeOut

- **Competition:** X Layer TapeOut Accelerate (OKX Web3 Developer Challenge / Build X series), tracker #265
- **Date:** 5 Dec 2026 (strategy written 09:50–10:45 WIB)
- **Deadline:** 7 Dec 2026 23:59 UTC = **8 Dec 2026 06:59 WIB** (provisional per terms, confirmed on official page)
- **Prize pool:** 100,000 USDT — 1st 20,000 (1 winner), 2nd 10,000 × 5, 3rd 6,000 × 5, **11 winners**
- **Status:** RESEARCH + STRATEGY DONE, BUILD STARTING. Ivan said "Gas" (5 Dec 09:34 WIB).
- **Language:** all competition output in English (standing rule, 3 Dec 2026).

## Rules

Dibaca 5 Des 2026. Sumber resmi: https://web3.okx.com/xlayer/build-x-series (dibaca lewat text fetch 5 Des 02:36 UTC).

- Projects must build within the TapeOut ecosystem and **either use TapeOut circuits, contracts, or onchain data on X Layer, or run on X Layer DeWEB**.
- Eligible directions: apps, games, online services, developer tools, circuit design, PoD mechanisms. Real Web2/Web3 user needs encouraged. Building on existing ecosystem tools welcome.
- Description must explain: product/service, target users + how to reach them, proposed revenue model, why users would pay and keep using it. (Circuit/tool/mechanism projects may explain use cases + commercial applications instead.)
- Circuit projects: submit processor contract address + circuit ID. Websites/apps/tools: access link + which TapeOut ecosystem projects/features used.
- Existing projects eligible only with substantial new development during the event (describe what was added).
- Individuals and teams welcome. Online; shortlisted teams attend offline Demo Day.
- Submit through the submission form before 7 Dec 2026 23:59 UTC. No separate registration — the form IS the submission.
- Judging (X Layer + TapeOut teams jointly): (1) User Value and Commercial Potential, (2) Innovation, (3) Ecosystem Integration (DeWEB, FabX, TapeCode, TapeKit, TapeSend — no specific tool required), (4) Product Readiness and User Experience, (5) Demo Video ≤ 3 min (problem, core-feature demo, target users + business model, how it uses TapeOut/ecosystem tools).
- FAQ (binding, from the page): interfaces/computation MAY run outside circuits. You MAY build using existing TapeOut processors, circuits and developer tools. No revenue needed yet. **Your project must use TapeOut circuits, contracts or onchain data on X Layer and provide the relevant addresses.**
- Terms: winners provide a self-custodial wallet; identity checks may be required; prizes paid in stages as winners work with X Layer/TapeOut to develop/grow the project; winners get X Layer PR support. Event terms + X Layer ToS apply. Restricted Persons ineligible.
- Deadline is marked **provisional** in the terms ("the official event page will confirm the final date") — re-verify before submit.

## Pemenang

Dibaca 5 Des 2026. **This event has no prior edition — there are no past winners to study.** The event opened 16 Oct 2026 and closes 7 Dec 2026 (7 weeks). Submission is form-based with no public leaderboard, so field size is UNKNOWN and EV is uncomputable — stated plainly, not guessed.

Closest analogues (facts, not inference):

| Analogue | What it proves | Numbers |
|---|---|---|
| ViperX (docs.viperx.site/roadmap, dibaca 5 Des) | A participant team moved its full trading stack to X Layer mainnet 16–17 Nov 2026 specifically for this hackathon. Sets the competitive bar: full-stack, circuit-gated, audit-intended. | 4 TapeOut risk circuits, each verified against all 65,536 inputs; agent registry 0x0991750A3196BF56f355aE18C1cec841DbF3a338; vault+router call circuits on every trade; 20x leverage rejected on-chain |
| tapeXO / Tapestry / BEM-DRAW (TapeOut weekly report Oct 12–18, via teletype.in) | Ecosystem apps with real users + revenue exist: verifiable X raffles, fully on-chain social, on-chain circuit raffles | Named as "commercial DeWEB apps with real users and revenue" (no user counts published) |
| TapeAPI (BruceLanLan/tapeapi, skillget listing) | The signed-receipt direction is real and actively built: sidecar in front of OpenAI/Anthropic-compatible APIs, every answer with a verifiable receipt | v3.0.0 released 2026-11-06; TAP-11 merged as Draft; passport/policy-circuit packages experimental 0.1.0 |
| tapeout.net launchpad (dibaca 5 Des 02:50 UTC) | The BNB side of TapeOut is ~1,500 micro token launches; most have 0–1 participants | Projects #1477–#1500 shown; e.g. #1499 1 participant, #1488 0 participants; "TapeOut Protocol v2.0 still in development, not deployed; factory upgradeable, 3/5 multisig" |
| DEPLOYR "Proof of Opinion" (deployr.airdropsea.com) | At least one competitor entry is a no-code-builder app — the bar is not uniformly high | Named entry, disclosed as "Built on DEPLOYR" |

**Patterns applied (from `winner-pattern-research` + `audit-win-strategy`):**
- Pattern 8 (hackathon): winners = one end-to-end flow that runs live + clickable proof. Our build is scoped to exactly one flow (compose → sign → send → verify) that must work live.
- Pattern 11: judges score the video + description, often without running the project. The video (≤3 min) and the description ARE the product being judged; the live deployment is supporting proof. Video is scheduled FIRST in the packaging plan, not last.
- Pattern 12: sponsor prizes go only to meaningful, repo-verified integration — wrappers are disqualified. Our integration must be real (live relay transport + live onchain reads, both demonstrable in the video), and the submission must state explicitly what is live vs what is not.
- Solodit method: studied the strongest visible entrant (ViperX) first — we do NOT compete in its lane (trading/risk circuits). We pick the adjacent empty lane (agent accountability).

## Frekuensi

Dibaca 5 Des 2026. Angka field (dari sumber di atas): pool 100,000 USDT; pemenang dibayar 11; hadiah pertama 20,000 USDT; durasi event 7 minggu (16 Okt – 7 Des 2026); 5 entri bernama yang terlihat (ViperX, tapeXO, Tapestry, BEM-DRAW, Proof of Opinion).

Kepadatan angle — dari 5 entri yang terlihat namanya:
- Trading/risk circuits: 1 dari 5 (ViperX, 20%)
- Raffles/social (tapeXO, Tapestry, BEM-DRAW): 3 dari 5 (60%)
- No-code opinion app (Proof of Opinion): 1 dari 5 (20%)
- Dipilih: agent-accountability / signed receipts: **0 dari 5 (0%)** — tidak ada satu pun entri terlihat di lane ini.

Angle yang dipilih dipakai 0% dari field yang terlihat (batas 10%) — lane sepi. Peringatan jujur: sampel terlihat cuma 5 entri; field total TIDAK DIKETAHUI (form-based, tanpa leaderboard publik), jadi 0% ini adalah estimasi dari sampel terlihat, bukan sensus field.

## Referensi

Dibaca 5 Des 2026. Minimal 3 referensi yang SUDAH dipelajari:

1. **TapeRelay Developer Guide (English)** — https://www.taperelay.com/docs/DEVELOPERS.en.md + llms.txt https://taperelay.com/llms.txt. Build surface: 5 official nodes (relay1–relay5), circuit setup ~0.08 OKB + gas, API key = free signature, user-to-user messaging free/no gas/no circuit, 5 GiB free per node, BEM (X Layer) 0x60e62Efa9405d6873C5deaBD4E6CC91c25363952, npm `@taperelay/client` + `@tapestore/client`, Node ≥ 22.12. Chat example needs no backend/circuit/key.
2. **TapeRelay example code (official, MIT)** — https://www.taperelay.com/examples/taperelay-examples-0.1.0-test.132.tar.gz (diunduh 5 Des). Berisi full client library source, TapeKit kernel, template-a drive, dan minimal two-person chat (examples/chat). Referensi transport + vendored client source kami.
3. **TapeAPI (BruceLanLan/tapeapi)** — https://www.skillget.dev/listings/brucelanlan-tapeapi?lang=en. Signed receipts for AI calls; v3.0.0 (2026-11-06); TAP-11 merged as Draft. Preceden arah receipt; produk kami adalah counterpart user-facing dari API layer-nya.
4. **ViperX docs** — https://docs.viperx.site/roadmap. Bar kompetisi di X Layer + pola proof (exhaustive circuit verification, on-chain enforcement). Juga mengonfirmasi "the TapeOut factory exists only on mainnet".
5. **Official event page** — https://web3.okx.com/xlayer/build-x-series (rules, criteria, FAQ, terms).

Skills yang sudah ada dan dipakai (~/workspace/custom-skills/): `karpathy-guidelines`, `hackathon-submit-checklist`, `winner-pattern-research`, `audit-win-strategy`, `entry-quality-control`. Coverage source: ~/workspace/skill-upgrade-20261203/installed-coverage.md (dibaca 5 Des). TIDAK ADA skill TapeOut-specific di inventory — dokumen TapeRelay di atas adalah sumber primer penggantinya.

## Strategi

**Concept — TapeReceipt: every AI-agent promise, in writing, verifiable by a stranger.**

**Problem:** AI agents now do paid work for people and for each other (design, code, research, trading signals) — but there is no standard proof that an agent did what it claimed, on the terms agreed. Screenshots can be faked, chat logs can be edited, and "trust me, I'm an AI" is not a receipt. Disputes are settled by vibes.

**Product:** a web app where any two parties (human or AI agent) exchange **signed receipts** for work: (1) Compose a receipt (task, deliverable hash, price, deadline, terms — structured JSON). (2) Sign it with your TapeRelay user identity (client-side key, no wallet, no gas). (3) Send it over TapeRelay (TapeOut ecosystem: E2E-encrypted, serverless messaging on X Layer-paid relay nodes). (4) Verify: the recipient — or any third party on the public Verify page — checks the signature against the sender's identity key and confirms delivery via the relay. A receipt verifies without trusting either party or any server. (5) Lifecycle: quote → accepted → delivered → confirmed / disputed (dispute = replay the receipt chain).

**Demo scenario (the video):** a buyer agent commissions a logo from a seller agent. Quote receipt → acceptance receipt → delivery receipt (with file hash) → confirmation receipt. Then a tampered copy is shown failing verification. All live over the real TapeRelay network, between two real identities.

**Differentiator konkret (kenapa entry ini menang):** (a) A receipt verifies **without trusting either party or any server** — signature + relay delivery, checked client-side on the public Verify page. (b) A **tampered receipt visibly FAILS** verification in the demo (negative control, not just a happy path). (c) **Two live agents** exchange receipts over the real TapeRelay network in the video — not a mock, not a localhost simulation. (d) Receipts can name an **ERC-8004 agent identity** (Ivan's AgentPass sun3o is an ERC-8004 identity — the tie-in is real and already exists). (e) Lane agent-accountability dipakai 0% dari field terlihat (lihat ## Frekuensi) — sementara lane trading sudah dikunci ViperX.

**Revenue model (required by the rules):** free for individuals (P2P receipts; messaging is free on TapeRelay). Paid "Receipt Vault" for teams/marketplaces: $9/seat/month for archived, searchable, exportable receipt history + dispute-resolution API for agent marketplaces. No revenue needed to enter; the model is stated honestly as proposed, not as existing.

**Kenapa ini menang:** satu alur end-to-end yang jalan live + bukti yang bisa diklik (pola pemenang #8); video + deskripsi sebagai produk yang dinilai (pola #11); integrasi sponsor yang bermakna dan terverifikasi di repo, bukan wrapper (pola #12).

## Juri Bayangan

Vision shadow judge SEBELUM submit, dengan bobot rubrik resmi (total 100%):
- User Value and Commercial Potential — 25%
- Innovation — 20%
- Ecosystem Integration — 20%
- Product Readiness and User Experience — 20%
- Demo Video — 15%

Thresholds (standing SOP): ≥60% SUBMIT, 40–60% REVISE once, <40% free still submits (entry ini gratis), paid HOLD + ask. Entry ini gratis, jadi skor <40% tetap submit — tapi skor rendah harus dilaporkan jujur, bukan didandani. Shadow judge dijalankan sebagai vision judge (melihat video + deskripsi + live demo seperti juri asli), BUKAN text-only mock. Jadwal: 7 Des siang, sebelum QC loop.

## Arena

Dibaca 5 Des 2026. Angka arena: pool 100,000 USDT; pemenang dibayar 11; hadiah pertama 20,000 USDT; kedua 10,000 USDT × 5; ketiga 6,000 USDT × 5; event 7 minggu (16 Okt – 7 Des 2026); deadline 7 Des 2026 23:59 UTC.

**Field size: UNKNOWN.** Submission form-based, tanpa leaderboard publik, tanpa jumlah entri. EV per entri **tidak bisa dihitung** — jangan kutip angka EV. Ilustrasi saja (BUKAN fakta): kalau field 100–300 entri (kisaran wajar untuk event OKX global 7 minggu, hadiah 100,000 USDT), P(paid) untuk entri bersih kira-kira 4–11%. Kisaran itu tebakan berilustrasi, bukan fakta.

**Waktu:** ~69 jam ke deadline saat strategi ditulis; tapi kapasitas review/QC/video parent baru bebas setelah DyeWise submit 7 Des ≤12:00 WIB — menyisakan **~19 jam** untuk shadow judge + QC clean pass + video + submit. Build HARUS selesai dan teruji paling lambat 7 Des 12:00 WIB. Itu deadline nyata untuk build.

**Biaya cash:** $0 kalau upgrade circuit TIDAK diambil. Kalau diambil: ~0.16 OKB (~$11.55 pada OKB $72.21) + gas — keputusan Ivan.

**Odds jujur:** P(paid place) satu digit rendah sampai ~10% kalau build bersih dan video bagus; P(1st) <1%. Entry ini adalah produk nyata yang di-ship + tiket lotere atas $100k dengan biaya marginal ~$0. Layak dikerjakan HANYA karena build-nya kecil, gratis, dan tidak menggeser DyeWise (yang prioritas).

## Verifikasi Fakta

Dibaca 5 Des 2026. Tabel kwitansi klaim — kolom: Klaim | Sumber primer | Tanggal baca | Cakupan | Status.

| Klaim | Sumber primer | Tanggal baca | Cakupan | Status |
|---|---|---|---|---|
| Pool 100,000 USDT; 1st 20,000; 2nd 5×10,000; 3rd 5×6,000; 11 pemenang | https://web3.okx.com/xlayer/build-x-series | 5 Des 2026 | Halaman resmi event | LIVE, terkonfirmasi |
| Deadline 7 Des 2026 23:59 UTC (= 8 Des 06:59 WIB); provisional | https://web3.okx.com/xlayer/build-x-series | 5 Des 2026 | Halaman resmi event (Terms §2, §7) | LIVE; verifikasi ulang sebelum submit |
| Wajib pakai TapeOut circuits/contracts/onchain data di X Layer + beri alamat; interface boleh di luar circuit; existing tools OK | https://web3.okx.com/xlayer/build-x-series | 5 Des 2026 | Halaman resmi event (Requirements + FAQ) | LIVE |
| Juri: 5 kriteria incl. Ecosystem Integration + Demo Video ≤3 mnt | https://web3.okx.com/xlayer/build-x-series | 5 Des 2026 | Halaman resmi event | LIVE |
| Event dibuka 16 Okt 2026 | https://teletype.in/@wessd6/tapeoutweekrep | 5 Des 2026 | Laporan mingguan sekunder; dikonfirmasi deployr + grants.watch | Terkonfirmasi 3 sumber |
| TapeRelay: 5 node; setup ~0.08 OKB + gas; messaging gratis/tanpa gas/tanpa circuit; 5 GiB gratis/node; BEM X Layer 0x60e62Efa9405d6873C5deaBD4E6CC91c25363952 | https://taperelay.com/llms.txt dan https://www.taperelay.com/docs/DEVELOPERS.en.md | 5 Des 2026 | Dokumen resmi TapeRelay | LIVE |
| Chat example tidak butuh backend/circuit/API key | https://www.taperelay.com/docs/DEVELOPERS.en.md (§2 langkah 7) + examples/chat | 5 Des 2026 | Dok resmi + kode | Terverifikasi di kode |
| ViperX: 4 risk circuit, verifikasi 65,536 input, registry 0x0991750A3196BF56f355aE18C1cec841DbF3a338, factory hanya di mainnet | https://docs.viperx.site/roadmap | 5 Des 2026 | Dok kompetitor | LIVE |
| OKB $72.21 | https://www.okx.com/api/v5/market/ticker?instId=OKB-USDT | 5 Des 2026 | Data market OKX | LIVE saat dibaca |
| X Layer chain ID 196 | https://www.taperelay.com/docs/DEVELOPERS.en.md dan https://docs.viperx.site/roadmap | 5 Des 2026 | Dok resmi | Terkonfirmasi 2 sumber |
| X Layer public RPC tidak terjangkau dari VM (4/4 timeout) | Tes curl langsung 5 Des ~10:00 WIB | 5 Des 2026 | Shell VM saja | TIDAK TERVERIFIKASI penyebabnya — egress juga down untuk google.com di waktu sama |
| Egress VM down 09:50–10:15 WIB (google/npm/relay1 timeout) | Tes curl langsung | 5 Des 2026 | Shell VM | TERAMATI; flap pulih sendiri di hari yang sama per pola sebelumnya |
| TapeOut v2.0 masih development, factory upgradeable, multisig 3/5 | https://tapeout.net/ | 5 Des 2026 | Situs resmi | LIVE |
| TapeAPI v3.0.0 (2026-11-06); TAP-11 Draft | https://www.skillget.dev/listings/brucelanlan-tapeapi?lang=en | 5 Des 2026 | Listing sekunder | Sesuai listing |
| Field size / jumlah entri | — (tidak ada sumber publik) | 5 Des 2026 | — | UNKNOWN (tidak ada sumber publik) |

## Kemasan

Jadwal kemasan (per `hackathon-submit-checklist`):
- **T-72 jam (5 Des 06:59 WIB — SUDAH LEWAT saat strategi ditulis):** kemasan TERLAMBAT dari jadwal ideal. Mitigasi: naskah video ditulis selama build; video direkam begitu build lulus tes live pertama (target 6 Des), bukan di T-72 jam. Dicatat sebagai risiko jadwal, bukan disembunyikan.
- **Build selesai + tes live pertama:** target **7 Des 06:00 WIB** (sebelum jendela submit DyeWise).
- **Video direkam (VO Kore, English, ≤3 menit, CRF 18, screenshot 2x):** target **7 Des 12:00–15:00 WIB** (kapasitas parent, setelah submit DyeWise). Video adalah artefak kemasan utama — frame pertama menunjukkan produk jalan.
- **README final:** target 7 Des 10:00 WIB — tanpa penanda basi ("in progress", "coming soon"), + lisensi MIT + setup dari nol.
- **Live URL HTTP 200:** target 7 Des 10:00 WIB — dari VM DAN dari luar (curl + browser). Deploy: Vercel (tapereceipt-ipan12.vercel.app, pola sama seperti HSK/AgentPass).
- **Vision shadow judge:** 7 Des siang, sebelum QC.
- **QC clean pass (`entry-quality-control`):** 7 Des, sebelum submit. Tanpa clean pass = submit apa adanya dengan temuan terbuka didaftar jujur, atau tahan.
- **Submit:** target **7 Des 18:00–20:00 WIB** (≥10 jam sebelum deadline) lewat form resmi. Submit butuh final check parent.
- **Langkah Ivan (masing-masing ≥24 jam sebelum deadline — aturan 24 jam):** (1) buat repo Ipan8/tapereceipt — tenggat 6 Des 12:00 WIB; (2) upload video YouTube (atau parent yang upload) — tenggat 7 Des 15:00 WIB; (3) keputusan upgrade circuit ~0.16 OKB (opsional) — tenggat 6 Des 12:00 WIB; (4) kehadiran Demo Day offline (hanya kalau shortlist) — keputusan Ivan nanti. Semua langkah Ivan bertanggal ≥24 jam sebelum deadline 8 Des 06:59 WIB, kecuali upload video yang dikerjakan parent sendiri.
- **Manifest kemasan:** `packaging-manifest.md` di folder ini (satu baris per artefak: video, README, live URL, screenshot, tiap langkah Ivan — kolom due | bukti | status).

## Build plan (ringkas — detail di README repo)

Stack: static web app, tanpa bundler/framework. Node 24 (v24.22.1 tersedia) untuk demo-agent scripts + `node:test`. Client library di-vendor dari tarball resmi MIT (tanpa npm install untuk inti app; `@noble/*` di-install saat egress pulih, atau di-vendor dari lockfile example).

**IN (satu alur, semua harus jalan live):** (1) Identity TapeRelay di-browser; (2) Compose + sign receipt (JSON) + kirim via TapeRelay; (3) Inbox: tarik + dekripsi + verifikasi signature client-side; lifecycle quote → accepted → delivered → confirmed/disputed; (4) Public Verify page (paste receipt → PASS/FAIL + alasan); (5) Onchain panel: live X Layer reads (BEM, relay nodes, alamat factory/registry) + graceful fallback saat RPC down; (6) Demo agents: dua script Node (buyer + seller) full exchange di relay live — untuk tes + video.

**CUT LIST (eksplisit di luar):** file attachments (butuh circuit sendiri), groups, payments/escrow (butuh kontrak + uang), DeWEB hosting (butuh circuit), mobile app, multi-node picker (default relay1), accounts/login (identity adalah akun).

**Live vs mocked (untuk submission):** LIVE — TapeRelay messaging/identity/signatures (network nyata), onchain reads (RPC nyata saat terjangkau). LOKAL — demo agent jalan dari mesin ini untuk video (mereka user relay nyata, bukan simulasi). TIDAK DIBANGUN — payments/escrow, file storage di circuit sendiri, DeWEB hosting.

**Eligibility honesty note:** app memakai TapeRelay (ekosistem TapeOut) sebagai transport DAN membaca onchain data TapeOut di X Layer dengan alamat nyata — memenuhi rules tertulis ("use TapeOut circuits, contracts, or onchain data on X Layer" + "explain which ecosystem projects/features you use"). Risiko sisa: garis keras FAQ bisa dibaca sebagai wajib circuit/kontrak; circuit sendiri (~0.16 OKB total, ~$11.55) akan membuatnya airtight — tercantum sebagai **upgrade Ivan-gated**, BUKAN syarat submit.

## Ivan-gated items (TIDAK dikerjakan tanpa dia)

1. **Repo creation** (Ipan8/tapereceipt) — connector tidak bisa buat repo; Ivan atau browser task yang buat. Dibutuhkan sebelum 6 Des untuk link submission.
2. **Circuit upgrade (opsional, ~0.16 OKB ≈ $11.55 + gas)** — buat circuit TapeOut asli untuk app di console TapeRelay (langkah browser wallet) + fund agent wallet dengan OKB. Membuat eligibility airtight + mengaktifkan file storage. TIDAK wajib untuk submit.
3. **Offline Demo Day attendance** (hanya kalau shortlist) — travel, keputusan Ivan.
4. **Winner wallet + identity checks** (hanya kalau menang) — alamat self-custodial wallet; jangan pernah share key.
