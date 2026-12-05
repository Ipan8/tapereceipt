// TapeReceipt demo agents — shared helpers (Node).
// Same flow as the browser app: identity in memory, publish the
// encryption key once, send receipts as TapeRelay self-notices, poll
// the inbox and verify each receipt on arrival.
// Needs network to relay1.taperelay.com:4246 — run when egress is up.
import {
  newSelfIdentity, selfAuth, generateKeyPair, publicKeyOf, hex,
  publishSelfKey, fetchSelfKey, makeSelfNotice, signSelfNotice,
  submitSelfNotice, openSelfNotice, updateSenders, createClient,
} from '../public/TapeRelay/client/src/taperelay.mjs';
import { buildReceipt, signReceipt, verifyReceipt, safeParse, summarize } from '../public/receipt.mjs';

export const NODE = process.env.TAPERECEIPT_NODE || 'relay1.taperelay.com:4246';
const now = () => Math.floor(Date.now() / 1000);

/** Create an agent: fresh identity + published encryption key. */
export async function makeAgent(name, node = NODE) {
  const id = newSelfIdentity({ host: node });
  const kp = generateKeyPair();
  await publishSelfKey(fetch, selfAuth(id.privateKey, node), kp.publicKey, { now: now() });
  const agent = {
    name,
    account: id.account,
    privateKey: id.privateKey,
    keys: { secretKey: kp.secretKey, publicKey: publicKeyOf(kp.secretKey) },
    auth: selfAuth(id.privateKey, node),
    node,
    client: createClient(),
    allowed: new Set(),
  };
  console.log(`[${name}] identity: ${agent.account}`);
  return agent;
}

async function allow(agent, who) {
  if (agent.allowed.has(who)) return;
  await updateSenders(fetch, agent.auth, { allow: [who], now: now() });
  agent.allowed.add(who);
}

/** Sign a receipt with the agent's key and send it to `to`. */
export async function sendReceipt(agent, fields) {
  const receipt = buildReceipt({ ...fields, from: agent.account });
  const signed = signReceipt(agent.privateKey, receipt);
  const { key } = await fetchSelfKey(fetch, fields.to);
  await allow(agent, fields.to);
  const notice = makeSelfNotice({
    from: agent.account, to: fields.to, message: JSON.stringify(signed),
    recipientKey: key, ownKey: agent.keys, createdAt: now(),
  });
  const sent = await submitSelfNotice(fetch, agent.auth, await signSelfNotice(agent.auth, notice), { now: now() });
  console.log(`[${agent.name}] sent ${summarize(signed)} (notice ${sent.id.slice(0, 12)}…)`);
  return signed;
}

/**
 * Poll the inbox until a receipt matching `predicate` arrives (and
 * verifies), or the timeout elapses. Marks messages read as it goes.
 */
export async function waitForReceipt(agent, predicate, { timeoutMs = 60000, pollMs = 3000 } = {}) {
  const seen = new Set();
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const page = await agent.client.inbox(agent.node, agent.auth, { limit: 100 });
    const ids = [];
    for (const it of page.items ?? []) {
      ids.push(it.id);
      if (it.read || seen.has(it.id)) continue;
      seen.add(it.id);
      const m = openSelfNotice(it, agent.keys, { me: agent.account });
      if (!m.ok) continue;
      const parsed = safeParse(m.text ?? '');
      if (!parsed || parsed.kind !== 'receipt') continue;
      const v = verifyReceipt(parsed);
      if (!v.ok) {
        console.log(`[${agent.name}] REJECTED a receipt that failed verification (${v.reason})`);
        continue;
      }
      console.log(`[${agent.name}] received (verified) ${summarize(parsed)}`);
      if (predicate(parsed)) {
        if (ids.length) await agent.client.markRead(agent.node, agent.auth, ids).catch(() => {});
        return parsed;
      }
    }
    if (ids.length) await agent.client.markRead(agent.node, agent.auth, ids).catch(() => {});
    await new Promise((r) => setTimeout(r, pollMs));
  }
  throw new Error(`[${agent.name}] timed out waiting for receipt`);
}
