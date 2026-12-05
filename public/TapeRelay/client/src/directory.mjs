// TapeRelay 客户端库：加密文件目录（TapeStore §7；D-039、D-048、D-057、D-068）。2026-10-12 由主编写窗口编写（CHANGELOG 第 152 条；阶段 3 第 2 步）。
// 一、目录的格式：明文 JSON 末尾补空格到 4,096 × 2ᵏ 字节；读的时候核对各字段；改写时原样保留自己不认识的字段（顶层和各项，I-054）。
// 二、改动：只有「放入一项」「去掉一项」两种，按信封哈希；同一信封只留最后一个（I-045）；「放入」要本版定义的字段都相同才算生效（I-059）。
// 三、读链上的目录，分出 TapeStore §7 第 2 步的几种情况：空、正常、钥匙换过、版本不认识、已损坏、本机没有私钥、解不开、读不到。
// 四、更新流程（TapeStore §7 第 1～8 步）：每台设备只记自己的改动，每次套到链上最新的目录上；写之前再看一眼；写完等至少 60 秒并等区块达到
//     finality，再读：仍是自己写的才清掉这次套上的改动，不是就重来（最多 3 轮）。
// 第 158 条（审查 16 的 I-117，D-137）：写目录只用本机当前的那把私钥对应的公钥（keyPairs 的第一项）；发现文件里是本机保留的旧公钥时挡下
// （discovery-has-old-key）；第 4 步等完没确认的交易后回到第 2 步（重新读发现文件、重新加密），不再只看目录的哈希。
// 要用户拿主意的地方（从空目录开始等），由调用方传入的 ask(kind, info) 回答，流程不替用户决定。写链、读链、本机的记录、时钟都由调用方传入：
// 浏览器里写链要用户的钱包确认；主网检查时每笔交易照安全规则 6 先给负责人看、等「确认」。这里不发任何交易，也不读 .env。
import { C, isAccount } from './core.mjs';
import { HEX64 } from './manifest.mjs';
import { planEncryptedFile, readEncryptedFile, ownKeyStatus } from './encrypted.mjs';
import { uploadFile } from './upload.mjs';
import { TapeRelayError } from './client.mjs';

export const KNOWN_ENTRY_FIELDS = Object.freeze(['envelope', 'servers', 'name', 'size', 'contentType']);
const SERVER_URL_RE = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*:[1-9][0-9]{0,4}$/i;     // 通知、目录里的 servers（TapeRelay §9.2）
const MAX_ROUNDS = 3;                 // 第 6 步：连续 3 次仍不成功就提示用户
const MIN_WAIT_MS = 60000;            // 第 6 步：确认后至少等 60 秒
const PENDING_TX_WAIT_MS = 300000;    // 第 4 步：有没确认的交易时最多等 5 分钟
const RECEIPT_WAIT_MS = 600000;       // 第 6 步：交易长时间没有确认（10 分钟）就按「没确认」处理
const FINALITY_WAIT_MS = 1800000;     // 第 6 步：等 finality 最多 30 分钟，超过就回到第 2 步
const POLL_MS = 5000;
const UNREADABLE_BEFORE_ASK = 3;      // 第 2 步：多次（3 次）仍读不到，才问用户要不要从空目录开始

function fail(code, message) { const e = new Error(message); e.code = code; throw e; }
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
/** 键排好序的 JSON：比较两个改动、两个字段是否相同 */
export const canon = (v) => JSON.stringify(v, (_, x) => (isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
const enc = new TextEncoder();

// ---- 一、格式 ----

/** 补齐的档位：4,096 × 2ᵏ 中不小于 len 的最小一档 */
export function directoryPadTarget(len) {
  let t = 4096;
  while (t < len) t *= 2;
  return t;
}
/** 目录 → 补齐后的明文字节 */
export function encodeDirectory(dir) {
  const json = JSON.stringify(dir);
  const len = enc.encode(json).length;
  return enc.encode(json + ' '.repeat(directoryPadTarget(len) - len));
}
/** 一项是否合格（TapeStore §7 的表）；不认识的字段不管 */
function entryOk(e) {
  return isObj(e) && typeof e.envelope === 'string' && HEX64.test(e.envelope)
    && (e.servers === undefined || (Array.isArray(e.servers) && e.servers.length >= 1 && e.servers.length <= 8 && e.servers.every((u) => typeof u === 'string' && SERVER_URL_RE.test(u))))
    && (e.name === undefined || typeof e.name === 'string') && (e.size === undefined || (Number.isSafeInteger(e.size) && e.size >= 1))
    && (e.contentType === undefined || typeof e.contentType === 'string');
}
/**
 * 读目录的明文（TapeStore §7）：返回目录对象，原样保留不认识的字段。version 是别的整数抛 unsupported-version；其余不合格抛 corrupt
 * （不是合法的 JSON、account 不是本电路、entries 不是数组、某一项不合格、envelope 重复）。
 */
export function parseDirectory(text, account) {
  let d;
  try { d = JSON.parse(text); } catch { fail('corrupt', '目录不是合法的 JSON'); }
  if (!isObj(d)) fail('corrupt', '目录不是 JSON 对象');
  if (d.version !== 1) fail(Number.isInteger(d.version) ? 'unsupported-version' : 'corrupt', '目录的 version 不认识');
  if (d.account !== account) fail('corrupt', '目录的 account 不是本电路');
  if (!Array.isArray(d.entries) || !d.entries.every(entryOk)) fail('corrupt', '目录的 entries 不合格');
  if (new Set(d.entries.map((e) => e.envelope)).size !== d.entries.length) fail('corrupt', '目录里有重复的信封');
  return d;
}

// ---- 二、改动 ----

/** 改动是否合格：{ op: 'put', entry }（entry 按 TapeStore §7 的表）或 { op: 'remove', envelope } */
export function checkOp(op) {
  if (op?.op === 'put' && entryOk(op.entry)) return op;
  if (op?.op === 'remove' && typeof op.envelope === 'string' && HEX64.test(op.envelope)) return op;
  return fail('bad-op', '改动只有「放入一项」「去掉一项」两种（TapeStore §7 第 1 步）');
}
const keyOf = (o) => (o.op === 'put' ? o.entry.envelope : o.envelope);
/** 同一个信封只留最后一个改动，顺序按各信封最后一次出现的先后 */
export function lastPerEnvelope(ops) {
  const m = new Map();
  for (const o of ops) { m.delete(keyOf(o)); m.set(keyOf(o), o); }
  return [...m.values()];
}
/** 第 7 步：改动是否已经生效。「放入」：同一信封那一项本版定义的字段都相同（不认识的不比）；「去掉」：目录里没有这个信封 */
export function isEffective(op, entries) {
  if (op.op === 'remove') return !entries.some((e) => e.envelope === op.envelope);
  return entries.some((e) => e.envelope === op.entry.envelope && KNOWN_ENTRY_FIELDS.every((k) => canon(e[k]) === canon(op.entry[k])));
}
/** 第 3 步：依次套上改动；「放入」整项换掉时保留原来那一项里不认识的字段 */
export function applyChanges(entries, ops) {
  let out = entries.map((e) => ({ ...e }));
  for (const o of ops) {
    if (o.op === 'remove') { out = out.filter((e) => e.envelope !== o.envelope); continue; }
    const i = out.findIndex((e) => e.envelope === o.entry.envelope);
    if (i < 0) { out.push({ ...o.entry }); continue; }
    const kept = Object.fromEntries(Object.entries(out[i]).filter(([k]) => !KNOWN_ENTRY_FIELDS.includes(k)));
    out[i] = { ...o.entry, ...kept };
  }
  return out;
}
/** 改写目录：顶层不认识的字段原样保留，只换 entries */
export const rewriteDirectory = (dir, ops) => ({ ...dir, entries: applyChanges(dir.entries, ops) });
/** 第 6 步等完、读到的仍是 N：只清掉这次套上的那些改动（按内容比）；同一信封之后又记下的留着新的（I-055） */
export const withoutApplied = (pending, applied) => pending.filter((o) => !applied.some((a) => canon(a) === canon(o)));

// ---- 三、读链上的目录 ----

/**
 * 按 Files §5.7 读目录并分类。H：链上目录的哈希（64 位十六进制），null 表示路径不存在。keyPairs：本机的密钥对（当前的和旧的）。
 * 返回 { kind, dir?, reason? }：kind 为 empty、ok、unsupported-version、corrupt、undecryptable、unreadable。
 */
export async function readDirectory(client, servers, H, keyPairs, account) {
  if (H === null) return { kind: 'empty', dir: { version: 1, account, entries: [] } };
  let r;
  try {
    r = await readEncryptedFile(client, servers, H, keyPairs);
  } catch (e) {
    if (e instanceof TapeRelayError) return { kind: 'unreadable', reason: e.code };      // 各台服务器都取不到，或者核对不过
    if (e?.code === 'no-slot') return { kind: 'undecryptable' };
    return { kind: 'corrupt', reason: e?.code ?? 'error' };                             // 哈希都对，内容却不合格：只能是写上去的就是这样
  }
  if (r.manifest.contentType !== C.directoryContentType) return { kind: 'corrupt', reason: 'content-type' };
  try {
    return { kind: 'ok', dir: parseDirectory(new TextDecoder('utf-8', { fatal: true }).decode(r.bytes), account) };
  } catch (e) {
    return e?.code === 'unsupported-version' ? { kind: 'unsupported-version' } : { kind: 'corrupt', reason: e?.code ?? 'error' };
  }
}

// ---- 四、更新流程 ----

const emptyState = () => ({ pending: [], protected: [], inflight: null, unreadable: 0 });

/**
 * 一台设备的目录更新器（TapeStore §7）。参数：
 * - account：本电路；keyPairs：本机的加密密钥对（当前的在前，换钥后保留的旧的在后）；
 * - client、servers、auth：读写自己服务器上的对象（servers 是自己发现文件列出的服务器名字，新目录的对象传到每一台；第 277 条起（I-209）
 *   一台没传上不耽误别的台，至少一台传好就往下写链，没传上的在 written 的结果里列出；调用方应当只给每台的主名字，同一台不要经两个名字传两遍）；
 *   readServers：读链上目录时问的服务器（不给就用 servers；可以带 443 的后备名字，第 277 条）；
 * - chain：{ readDirectoryHash({ final }) → 64 位十六进制或 null（TapeRelay §3.5 读链，final 为 true 时读已达到 finality 的区块），
 *            discovery() → { encryptionKey, currentHolder }（发现文件里那一项、电路的当前持有人），
 *            hasPendingTx() → 持有人的账户有没有没确认的交易，writeDirectory(N) → { tx }（持有人的钱包 putFile；挂单期间抛 code 为 listed 的错），
 *            receipt(tx) → { status: pending | confirmed | failed | replaced | dropped, block }，isFinal(block) → 这个区块是否达到 finality }；
 * - local：{ load() → 记录或 null, save(记录) }，本机持久保存（应用重启后接着等完）；
 * - ask(kind, info) → 用户是否同意：start-empty-corrupt、start-empty-foreign、start-empty-unreadable（都是「从空目录开始」）；
 * - clock：{ now() → 毫秒, sleep(毫秒) }。
 */
export function createDirectoryUpdater({ account, keyPairs, client, servers, readServers = null, auth, chain, local, ask = async () => false, clock }) {
  if (!isAccount(account)) fail('bad-address', 'account 要是电路名，例如 1.2.0（TapeRelay §3.2）');
  const readFrom = readServers ?? servers;                   // 第 277 条：读目录可以另给一份名单（例如带 443 的后备名字），传新目录只用 servers
  let busy = false;
  // 本机的记录只有一份在内存里：record() 和 update() 改的是同一个对象，等待期间记下的改动不会被 update() 存回的旧内容盖掉（I-055）
  let shared = null;
  const load = async () => (shared ??= { ...emptyState(), ...((await local.load()) ?? {}) });
  const save = (s) => local.save(JSON.parse(JSON.stringify(s)));
  /** 发现文件里的加密公钥与本机密钥的关系：只认本机当前的那一把（keyPairs[0]），见 encrypted.mjs 的 ownKeyStatus（第 158 条，D-137） */
  const keyStatus = async () => ownKeyStatus(await chain.discovery(), account, keyPairs);

  /** 第 6 步：等交易确认、至少 60 秒、区块达到 finality，再读。返回 done（仍是 N，已清掉套上的改动）或 retry（回到第 2 步） */
  async function finishInflight(state) {
    const f = state.inflight;
    if (f.confirmedAt === null) {
      let rec = { status: 'unknown' };
      if (f.tx) {
        const until = clock.now() + RECEIPT_WAIT_MS;
        rec = await chain.receipt(f.tx);
        while (rec.status === 'pending' && clock.now() < until) { await clock.sleep(POLL_MS); rec = await chain.receipt(f.tx); }
      }
      if (rec.status === 'confirmed') { f.confirmedAt = clock.now(); f.block = rec.block; }
      else if ((await chain.readDirectoryHash()) === f.N) { f.confirmedAt = clock.now(); f.block = null; }   // 例如「加速」用同样的内容另发了一笔；或重启后才读到 N（I-062、I-066）
      else {                                                                                                // 失败、被取代、作废、长时间没确认：改动留着，回到第 2 步（I-066：这些改动受保护）
        state.protected = lastPerEnvelope([...state.protected, ...f.applied]);
        state.inflight = null;
        await save(state);
        return 'retry';
      }
      await save(state);
    }
    let finalOk = false;
    for (;;) {
      if ((await chain.readDirectoryHash()) !== f.N) break;                                                  // 已被覆盖：不用再等，下面再读时回到第 2 步
      const enough = clock.now() - f.confirmedAt >= MIN_WAIT_MS;
      finalOk = f.block !== null ? await chain.isFinal(f.block) : (await chain.readDirectoryHash({ final: true })) === f.N;
      if (enough && finalOk) break;
      if (clock.now() - f.confirmedAt > FINALITY_WAIT_MS) {                                                  // 等太久还没到 finality：改动留着（受保护），回到第 2 步
        state.protected = lastPerEnvelope([...state.protected, ...f.applied]);
        state.inflight = null;
        await save(state);
        return 'retry';
      }
      await clock.sleep(POLL_MS);
    }
    const now = await chain.readDirectoryHash();
    if (now === f.N && finalOk && clock.now() - f.confirmedAt >= MIN_WAIT_MS) {
      state.pending = withoutApplied(state.pending, f.applied);                                             // 只清这次套上的（I-055）
      state.protected = [];
      state.inflight = null;
      await save(state);
      return 'done';
    }
    state.inflight = null;                                                                                  // 不是 N：别的设备在此期间写过，回到第 2 步
    await save(state);
    return 'retry';
  }

  return {
    /** 第 1 步：记下一个改动（同一信封只留最后一个） */
    async record(op) {
      checkOp(op);
      const state = await load();
      state.pending = lastPerEnvelope([...state.pending, JSON.parse(JSON.stringify(op))]);
      await save(state);
    },
    /** 本机记下、还没在链上看到效果的改动 */
    async pending() { return (await load()).pending; },
    /** 读链上的目录（给列文件用），返回 readDirectory 的结果 */
    async read() { return readDirectory(client, readFrom, await chain.readDirectoryHash(), keyPairs, account); },
    /**
     * 第 2～8 步。返回 { status, ... }：written（N；missingOn：新目录没传上的服务器名字，第 277 条，I-209）、up-to-date、blocked（reason：need-new-key、discovery-has-old-key、unsupported-version、need-import、need-key-setup、
     * corrupt、foreign、unreadable、listed、pending-tx）、retry-later、busy。中途出错（例如读链失败）抛出，下次调用会接着做完。
     */
    async update() {
      if (busy) return { status: 'busy' };
      busy = true;
      try {
        const state = await load();
        let written = null, missingOn = [], failures = 0, waitUntil = null;   // waitUntil：第 4 步等别的交易，这次调用合计最多等 5 分钟（回到第 2 步不重新计时）
        for (let guard = 0; guard < 20; guard++) {
          if (failures >= MAX_ROUNDS) return { status: 'retry-later' };
          if (state.inflight) {                                       // 发出的写入还没等完（这一轮的，或上次运行留下的）：按第 6 步接着等
            const { N, missingOn: miss = [] } = state.inflight;
            if ((await finishInflight(state)) === 'done') { written = N; missingOn = miss; failures = 0; } else failures++;
            continue;                                                 // 都回到第 2 步：等待期间又记下的改动，下一轮接着写
          }
          // 第 2 步：读链上的目录，分情况
          const H = await chain.readDirectoryHash();
          const key = await keyStatus();
          if (key.old) return { status: 'blocked', reason: 'discovery-has-old-key' };                // 发现文件里是本机保留的旧公钥：可能被链上操作员改回，或换钥没做完（TapeRelay §4.4，D-137）；不用再读目录
          const r = await readDirectory(client, readFrom, H, keyPairs, account);
          let dir;
          if (r.kind === 'ok' || r.kind === 'empty') {
            if (r.kind === 'ok' && !key.ours) return { status: 'blocked', reason: 'need-new-key' };   // 另一台设备换过钥：不得改写，也不得用旧公钥包新目录（I-078）
            if (r.kind === 'empty' && !key.ours && key.signed) return { status: 'blocked', reason: 'need-import' };   // 目录还空，发现文件里是别的设备设好的公钥：提示导入，不提示重设（第 158 条，I-120）
            dir = r.dir;
            if (state.unreadable) { state.unreadable = 0; await save(state); }
          } else if (r.kind === 'unsupported-version') {
            return { status: 'blocked', reason: 'unsupported-version' };
          } else if (r.kind === 'undecryptable' && key.holderIsCurrent && !key.onDevice) {
            return { status: 'blocked', reason: 'need-import' };                                    // 新装的设备还没导入私钥（TapeRelay §4.5）
          } else {
            if (r.kind === 'unreadable') {
              state.unreadable += 1;
              await save(state);
              if (state.unreadable < UNREADABLE_BEFORE_ASK) return { status: 'blocked', reason: 'unreadable' };
            }
            const reason = r.kind === 'undecryptable' ? 'foreign' : r.kind;                         // corrupt、foreign、unreadable
            if (!(await ask(`start-empty-${reason}`, { directory: H }))) return { status: 'blocked', reason };
            if (!key.valid) return { status: 'blocked', reason: 'need-key-setup' };                  // 从空目录开始之前必须先设好自己的加密公钥（I-065）
            dir = { version: 1, account, entries: [] };
            state.unreadable = 0;
          }
          // 第 7 步：清掉已经生效的改动；受保护的（发出后没等完就回到第 2 步的）不清（I-066）
          state.pending = state.pending.filter((o) => state.protected.some((p) => canon(p) === canon(o)) || !isEffective(o, dir.entries));
          await save(state);
          if (!state.pending.length) return written ? { status: 'written', directory: written, missingOn } : { status: 'up-to-date', directory: H };
          if (!key.ours) return { status: 'blocked', reason: 'need-key-setup' };
          // 第 3 步：套上改动、补齐、加密（只包给自己发现文件里的那把公钥），传到自己的每一台服务器；N 和这次套上的改动先记在本机（I-062）
          const applied = state.pending.slice();
          const plan = await planEncryptedFile(encodeDirectory(rewriteDirectory(dir, applied)), { name: 'directory', contentType: C.directoryContentType, from: account, selfKey: key.ours.publicKey, padSlots: false });
          // 第 277 条（I-209）：一台没传上不耽误别的台；至少一台传好才往下走（一台都没传上就抛出第一台的错，同以前），没传上的记下、写完后交给调用方
          const missed = [];
          let firstError = null;
          try {
            for (const name of servers) {
              try { await uploadFile(client, name, auth, null, { plan }); } catch (e) { firstError ??= e; missed.push(name); }
            }
          } finally { plan.dispose(); }
          if (missed.length === servers.length) throw firstError ?? Object.assign(new Error('没有可以传的服务器'), { code: 'no-servers' });
          state.inflight = { applied, N: plan.envelope.sha256, H, tx: null, confirmedAt: null, block: null, missingOn: missed };
          await save(state);
          // 第 4 步：发交易之前再读一次，不再是 H 就回到第 2 步；有没确认的交易就等它确认（最多 5 分钟），再回到第 2 步：
          // 等的那笔常常是另一台设备换钥时改写发现文件的那一笔，回到第 2 步才会重新读发现文件（第 158 条，I-117 第 1 点）
          if ((await chain.readDirectoryHash()) !== H) { state.inflight = null; await save(state); failures++; continue; }
          if (await chain.hasPendingTx()) {
            waitUntil ??= clock.now() + PENDING_TX_WAIT_MS;
            while (await chain.hasPendingTx()) {
              if (clock.now() >= waitUntil) { state.inflight = null; await save(state); return { status: 'blocked', reason: 'pending-tx' }; }
              await clock.sleep(POLL_MS);
            }
            state.inflight = null;
            await save(state);
            continue;
          }
          // 第 5 步：持有人的钱包写入 N
          let tx;
          try { ({ tx } = await chain.writeDirectory(state.inflight.N)); } catch (e) {
            if (e?.code === 'listed') { state.inflight = null; await save(state); return { status: 'blocked', reason: 'listed' }; }
            throw e;                                                  // 交易可能已经发出：inflight 留着，下次调用按第 6 步接着处理
          }
          state.inflight.tx = tx;
          await save(state);
        }
        return { status: 'retry-later' };
      } finally {
        busy = false;
      }
    },
  };
}
