// TapeReceipt — web app.
// Adapts the official TapeRelay two-person chat example
// (examples/chat/public/app.mjs, MIT): same identity model, same
// send/receive flow — but the message body is a signed receipt JSON,
// and every receipt is verified client-side on arrival and on the
// public Verify page. No backend, no wallet, no circuit, no API key.
// Identity + encryption keys live in this browser's localStorage.
// Receipts are ALSO stored locally (the relay deletes on read).
import {
  newSelfIdentity, selfAuth, generateKeyPair, publicKeyOf, hex, fromHex,
  isSelfAccount, publishSelfKey, fetchSelfKey, makeSelfNotice,
  signSelfNotice, submitSelfNotice, openSelfNotice, subscribeNotices,
  updateSenders, listSenders, createClient, deliveryStatus,
} from '/TapeRelay/client/src/taperelay.mjs';
import {
  buildReceipt, signReceipt, verifyReceipt, safeParse, isLegalReply,
  summarize, receiptBytes, RECEIPT_MAX_BYTES, NEXT_TYPE, TERMINAL_TYPES,
} from './receipt.mjs';
import { readOnchainPanel, readRelayStatus, formatToken, BEM_TOKEN, AGENT_WALLET } from './onchain.mjs';

const $ = (id) => document.getElementById(id);
const node = new URLSearchParams(location.search).get('node') || 'relay1.taperelay.com:4246';
const now = () => Math.floor(Date.now() / 1000);
const STORE = `tapereceipt:${node}`;
const client = createClient();
const show = (text, err = false) => { $('msg').textContent = text; $('msg').className = err ? 'err' : ''; };
const load = (k) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

function plain(e) {
  const code = String(e?.code ?? '');
  const m = String(e?.message ?? '');
  if (code === 'no-encryption-key') return 'That address has no public encryption key on the node: wrong address, or they never opened TapeReceipt';
  if (code === 'publish-failed' && e?.reason === 'not-admitted') return 'This node does not admit new identities (relay1 does not require admission)';
  if (code === 'publish-failed') return 'Public key was not published, refresh and retry';
  if (code === 'unreachable' || e instanceof TypeError || /failed to fetch|load failed|networkerror/i.test(m)) return `Cannot reach node ${node} — check the network and refresh`;
  if (code === 'rate-limited' || code === 'http-429' || /HTTP 429/.test(m)) return 'Too fast — wait a moment and retry';
  if (/^http-\d+$/.test(code)) return `Node failed (HTTP ${code.slice(5)}) — wait and retry`;
  return /[a-z]/i.test(m) ? m : 'Something went wrong — refresh and retry';
}

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function receiptCard(r, verification) {
  const v = verification ?? verifyReceipt(r);
  const badge = v.ok
    ? '<span class="badge ok">✓ signature valid</span>'
    : `<span class="badge bad">✗ ${esc(v.reason ?? 'invalid')}</span>`;
  const price = r.amount ? `${esc(r.amount)} ${esc(r.currency ?? '')}`.trim() : 'no price';
  const dl = r.deadline ? new Date(r.deadline * 1000).toLocaleString() : 'no deadline';
  const hash = r.deliverable ? `<div>Deliverable hash: <code>${esc(r.deliverable)}</code></div>` : '';
  return `<div class="card">
    <div class="card-head"><b>${esc(r.type.toUpperCase())}</b> ${badge} <span class="muted">${esc(r.id)}</span></div>
    <div>${esc(r.task)}</div>
    <div class="muted">Price: ${price} · Deadline: ${esc(dl)}</div>
    ${hash}
    <div class="muted">From: <code>${esc(r.from)}</code></div>
    <div class="muted">To: <code>${esc(r.to)}</code></div>
    ${r.terms ? `<div>Terms: ${esc(r.terms)}</div>` : ''}
    ${r.agentId ? `<div class="muted">Agent ID (ERC-8004): ${esc(r.agentId)}</div>` : ''}
    <div class="card-actions" data-id="${esc(r.id)}"></div>
  </div>`;
}

async function main() {
  $('node').textContent = node;
  let saved = load(STORE);
  if (!saved) {
    const id = newSelfIdentity({ host: node });
    const kp = generateKeyPair();
    await publishSelfKey(fetch, selfAuth(id.privateKey, node), kp.publicKey, { now: now() });
    saved = { privateKey: hex(id.privateKey), secretKey: hex(kp.secretKey), allowed: [], receipts: [] };
    save(STORE, saved);
  }
  const me = newSelfIdentity({ host: node, privateKey: fromHex(saved.privateKey) });
  const secretKey = fromHex(saved.secretKey);
  const keys = { secretKey, publicKey: publicKeyOf(secretKey) };
  const auth = selfAuth(me.privateKey, node);
  const receipts = new Map((saved.receipts ?? []).map((r) => [r.id, r]));
  const persist = () => save(STORE, { ...saved, receipts: [...receipts.values()] });

  const allowed = new Set(saved.allowed ?? []);
  const allow = async (who) => {
    if (!allowed.has(who)) {
      await updateSenders(fetch, auth, { allow: [who], now: now() });
      allowed.add(who);
      save(STORE, { ...saved, allowed: [...allowed] });
    }
  };

  $('me').textContent = me.account;
  $('copy').disabled = false;
  $('copy').onclick = () => navigator.clipboard.writeText(me.account).then(() => show('Address copied'), () => show('Copy failed — select it manually', true));

  // --- Identity / receipt export (pure client-side JSON downloads) -----
  const downloadJson = (filename, obj) => {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $('export-identity').onclick = () => {
    downloadJson(`tapereceipt-identity-${me.account.slice(4, 12)}.json`, {
      app: 'TapeReceipt', node, account: me.account,
      privateKey: saved.privateKey, secretKey: saved.secretKey,
      exportedAt: new Date().toISOString(),
    });
    show('Identity exported — keep the JSON file safe; anyone with it can sign as you');
  };
  $('export-receipts').onclick = () => {
    const list = [...receipts.values()].sort((a, b) => b.createdAt - a.createdAt);
    downloadJson(`tapereceipt-receipts-${new Date().toISOString().slice(0, 10)}.json`, {
      app: 'TapeReceipt', node, account: me.account,
      exportedAt: new Date().toISOString(), count: list.length, receipts: list,
    });
    show(`Downloaded ${list.length} receipt${list.length === 1 ? '' : 's'} as JSON`);
  };

  // --- Inbox rendering -------------------------------------------------
  const renderInbox = () => {
    const list = [...receipts.values()].sort((a, b) => b.createdAt - a.createdAt);
    // Threads that already ended (confirm/dispute) take no more replies —
    // otherwise a confirmed thread would still offer "Reply: deliver".
    const terminalThreads = new Set(list.filter((r) => TERMINAL_TYPES.includes(r.type)).map((r) => r.thread));
    $('inbox').innerHTML = list.length
      ? list.map((r) => receiptCard(r)).join('')
      : '<p class="muted">No receipts yet. Compose one below, or wait for someone to send you one.</p>';
    // Wire reply buttons per card.
    for (const el of document.querySelectorAll('#inbox .card-actions')) {
      const r = receipts.get(el.dataset.id);
      if (!r) continue;
      // Copy JSON: every card (including terminal threads) gets one, so a
      // recipient can always take a receipt's JSON to the public Verify box.
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.textContent = 'Copy JSON';
      copyBtn.onclick = () => navigator.clipboard.writeText(JSON.stringify(r, null, 2)).then(
        () => show(`Receipt ${r.id} JSON copied — paste it into Verify below`),
        () => show('Copy failed — clipboard blocked in this browser', true));
      el.append(copyBtn);
      if (terminalThreads.has(r.thread)) continue;
      const next = NEXT_TYPE[r.type];
      // The party who acts next: accept/confirm come from the recipient,
      // deliver comes from the seller (the accept's sender). The old rule
      // (r.to === me for every type) left the seller with no way to deliver
      // after accepting — the thread dead-ended in the UI.
      const iActNext = next === 'deliver' ? r.from === me.account : r.to === me.account;
      const canReply = iActNext && next && !['confirm', 'dispute'].includes(r.type);
      if (canReply) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = `Reply: ${next}`;
        btn.onclick = () => replyTo(r, next);
        el.append(btn);
      }
      if ((r.to === me.account || r.from === me.account) && !['confirm', 'dispute'].includes(r.type)) {
        const d = document.createElement('button');
        d.type = 'button';
        d.textContent = 'Dispute';
        d.onclick = () => replyTo(r, 'dispute');
        el.append(d);
      }
    }
  };

  const storeReceipt = (r) => { if (!receipts.has(r.id)) { receipts.set(r.id, r); persist(); } };

  const receive = (m) => {
    const parsed = safeParse(m.text ?? '');
    if (!parsed || parsed.kind !== 'receipt') return; // not a receipt — ignore
    const v = verifyReceipt(parsed);
    if (!v.ok) {
      show(`Received a receipt that FAILED verification (${v.reason}) — not stored`, true);
      return;
    }
    storeReceipt(parsed);
    renderInbox();
  };

  const markRead = (ids) => (ids.length ? client.markRead(node, auth, ids).catch(() => {}) : null);
  const pull = async () => {
    let cursor;
    do {
      const page = await client.inbox(node, auth, { cursor, limit: 100 });
      const ids = [];
      for (const it of page.items ?? []) {
        ids.push(it.id);
        if (it.read) continue;
        const m = openSelfNotice(it, keys, { me: me.account });
        if (m.ok) receive(m);
      }
      await markRead(ids);
      cursor = page.next;
    } while (cursor);
  };
  await pull().catch((e) => show(`Inbox pull failed: ${plain(e)}`, true));
  renderInbox();

  const pending = await listSenders(fetch, auth, { state: 'pending', limit: 100, now: now() }).catch(() => ({ items: [] }));
  for (const x of pending.items ?? []) {
    if (!isSelfAccount(x.sender) || allowed.has(x.sender)) continue;
    const li = document.createElement('li');
    li.textContent = `${x.sender} sent you something — approve to receive more. `;
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = 'Approve';
    b.onclick = () => allow(x.sender).then(() => { show('Approved'); li.remove(); }, (e) => show(`Approve failed: ${plain(e)}`, true));
    li.append(b);
    $('pending').append(li);
  }

  let poll = null;
  const pushDown = () => { $('push').hidden = false; poll ??= setInterval(() => pull().catch(() => {}), 5000); };
  const pushUp = () => { $('push').hidden = true; if (poll) { clearInterval(poll); poll = null; pull().catch(() => {}); } };
  const pushHttp = async (url, init) => {
    let res;
    try { res = await fetch(url, init); } catch (e) { if (!init?.signal?.aborted) pushDown(); throw e; }
    if (res.status === 200) pushUp(); else pushDown();
    return res;
  };
  subscribeNotices(pushHttp, auth, {
    keyPair: keys, now,
    onNotice: (m) => { receive(m); markRead([m.id]); },
    onError: (e) => { if (e.item) { markRead([e.item.id]); return show('Received a message that failed checks — skipped', true); } pushDown(); },
  });
  setTimeout(() => pull().catch(() => {}), 5000);
  // Poll fallback: server-sent push can stall silently behind proxies
  // (connected but no events), which would leave the inbox stale forever.
  // A cheap 10s poll guarantees delivery even when push is wedged.
  setInterval(() => pull().catch(() => {}), 10000);

  // --- Send ------------------------------------------------------------
  async function sendReceipt(receipt) {
    const to = receipt.to;
    const { key } = await fetchSelfKey(fetch, to);
    await allow(to);
    const notice = makeSelfNotice({
      from: me.account, to, message: JSON.stringify(receipt),
      recipientKey: key, ownKey: keys, createdAt: now(),
    });
    const sent = await submitSelfNotice(fetch, auth, await signSelfNotice(auth, notice), { now: now() });
    storeReceipt(receipt);
    renderInbox();
    setTimeout(async () => {
      try {
        const s = await deliveryStatus(client, sent.server, sent.id);
        if (s.status === 'failed') show('Receipt was not delivered: the other side has not approved you yet', true);
      } catch { /* delivered-and-deleted nodes: nothing to check */ }
    }, 4000);
  }

  $('compose').onsubmit = async (ev) => {
    ev.preventDefault();
    const to = $('to').value.trim();
    if (!isSelfAccount(to)) return show('Recipient address must look like key:0x…@relay1.taperelay.com:4246', true);
    try {
      const receipt = buildReceipt({
        type: 'quote',
        from: me.account,
        to,
        task: $('task').value,
        amount: $('amount').value || null,
        currency: $('currency').value || null,
        deadline: $('deadline').value ? Math.floor(new Date($('deadline').value).getTime() / 1000) : null,
        terms: $('terms').value,
        agentId: $('agentid').value || null,
      });
      const signed = signReceipt(me.privateKey, receipt);
      await sendReceipt(signed);
      $('compose').reset();
      show(`Receipt ${signed.id} signed and sent (${receiptBytes(signed)} bytes)`);
    } catch (e) {
      show(`Could not send: ${e.message}`, true);
    }
  };

  async function replyTo(prev, type) {
    try {
      // The reply goes to the OTHER party in the thread: normally the
      // replier is the recipient (to = prev.from), but the deliver step is
      // sent by the accept's sender, so then the recipient is prev.to.
      // The old code always used prev.from, which sent the deliver receipt
      // back to the seller itself — the buyer never saw it.
      const reply = buildReceipt({
        type, thread: prev.thread, from: me.account,
        to: me.account === prev.from ? prev.to : prev.from,
        task: prev.task, deliverable: type === 'deliver' ? promptDeliverable() : prev.deliverable,
        amount: prev.amount, currency: prev.currency, deadline: prev.deadline,
        terms: prev.terms, agentId: prev.agentId,
      });
      if (!isLegalReply(prev, reply)) return show('That reply is not legal for this receipt state', true);
      const signed = signReceipt(me.privateKey, reply);
      await sendReceipt(signed);
      show(`Reply sent: ${type} (${signed.id})`);
    } catch (e) {
      show(`Could not reply: ${e.message}`, true);
    }
  }

  function promptDeliverable() {
    const h = window.prompt('Deliverable hash (sha256 of the delivered file, optional — leave empty to skip):', '');
    return h && h.trim() ? h.trim() : null;
  }

  // --- Verify page ------------------------------------------------------
  $('verify-form').onsubmit = (ev) => {
    ev.preventDefault();
    const parsed = safeParse($('verify-input').value.trim());
    if (!parsed) { $('verify-result').innerHTML = '<span class="badge bad">✗ not valid JSON</span>'; return; }
    const v = verifyReceipt(parsed);
    $('verify-result').innerHTML = v.ok
      ? `<span class="badge ok">✓ VALID — signed by ${esc(v.receipt.from)}</span>` + receiptCard(v.receipt, v)
      : `<span class="badge bad">✗ INVALID — ${esc(v.reason)}</span>` +
        (v.receipt ? receiptCard(v.receipt, v) : '<p class="muted">The receipt could not be parsed as a TapeReceipt.</p>');
  };
  $('verify-demo').onclick = () => {
    // A tampered copy of a real-shaped receipt: signature will not match.
    const demo = {
      v: 1, kind: 'receipt', type: 'quote', id: 'tr_demo0000000000', thread: 'tr_demo0000000000',
      from: 'key:0x0000000000000000000000000000000000000000@relay1.taperelay.com:4246',
      to: 'key:0x0000000000000000000000000000000000000000@relay1.taperelay.com:4246',
      task: 'Demo receipt (tampered)', deliverable: null, amount: '25', currency: 'USDC',
      deadline: null, terms: '', agentId: null, createdAt: now(),
      sig: '0x' + '11'.repeat(65),
    };
    $('verify-input').value = JSON.stringify(demo, null, 2);
    $('verify-form').requestSubmit();
  };

  // --- Onchain panel ------------------------------------------------------
  const renderOnchain = async () => {
    $('onchain').innerHTML = '<p class="muted">Reading X Layer…</p>';
    const [panel, relay] = await Promise.all([readOnchainPanel(), readRelayStatus()]);
    if (!panel.ok) {
      $('onchain').innerHTML = `<p class="err">X Layer RPC unreachable from this network right now (${esc(panel.error ?? 'unknown')}). Showing last-known addresses instead — no numbers are faked.</p>
        <p>BEM token: <code>${BEM_TOKEN}</code><br>Agent wallet: <code>${AGENT_WALLET}</code><br>Chain ID: 196 (X Layer)</p>`;
    } else {
      $('onchain').innerHTML = `<p>RPC: <code>${esc(panel.rpc)}</code> · Chain ID: ${panel.chainId} · Block: ${panel.blockNumber.toLocaleString()}</p>
        <p>BEM total supply: <b>${formatToken(panel.bemTotalSupply, panel.bemDecimals)} BEM</b><br>
        Agent wallet BEM balance: <b>${formatToken(panel.bemAgentBalance, panel.bemDecimals)} BEM</b><br>
        Agent wallet: <code>${AGENT_WALLET}</code><br>
        BEM token: <code>${BEM_TOKEN}</code> (decimals: ${panel.bemDecimals})</p>`;
    }
    $('onchain').innerHTML += relay.ok
      ? `<p>Relay relay1: reachable</p>`
      : `<p class="muted">Relay relay1: unreachable from this network (${esc(relay.error ?? '')})</p>`;
  };
  $('refresh-onchain').onclick = () => renderOnchain();
  renderOnchain();
}

main().catch((e) => {
  if ($('me').textContent === 'Generating…') $('me').textContent = 'not generated';
  show(plain(e), true);
});
