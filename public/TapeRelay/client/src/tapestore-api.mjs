// TapeStore 给开发者的简单接口（D-511 甲）。2026-10-29 由主编写窗口编写（CHANGELOG 第 454 条）。
// 一枚电路、它发现文件里的几台服务器、一种签名方式，就能上传公开文件、读回核对、核对和补副本、删除、查用量。
// 底下全是客户端库原有的函数（uploadToServers、readFile、fileObjects、checkReplicas、repairReplicas……），这里只把它们串好，
// 并挡住几处容易用错的地方：
// - 删除（释放，TapeStore §4.3）只认持有人的钱包和带 release 范围的开发者密钥（D-520，删掉的在回收站里至少留 7 天，TapeStore §4.5）；
//   同一枚电路里别的文件可能用到相同的块（内容相同的对象只记一份），删之前要给出还要留着的文件（keep），
//   它们用到的对象不释放；释放之后服务器照保存期限再删（TapeStore §5.2），在那之前还读得到；
// - 私钥（privateKey）只给持有人钱包的私钥，只在自己的后台用（模板 A，docs/DEVELOPERS.md 第 1、11 节），不放进网页；
//   开发者密钥（developerKey，2026-10-29，D-520）同样只放在自己的后台、环境变量里，不放进网页、代码库。
// 加密文件、收发通知、名字指针用两个包导出的其余函数（完整的客户端库）。
import { HEX64, isAccount, fromHex, normalizeCircuitInput } from './core.mjs';
import { walletAuth } from './session.mjs';
import { developerKeyAuth, describeDeveloperKey, serversOfKey, checkDeveloperKeyExpiry, refusedMessage, NO_DEVELOPER_KEY_MESSAGE } from './devkey.mjs';
import { keyWallet } from './wallet.mjs';
import { planPublicFile, parseManifest } from './files.mjs';
import { MAX_MANIFEST } from './manifest.mjs';
import { uploadToServers, checkServers } from './upload.mjs';
import { readObject, readFile } from './read.mjs';
import { fileObjects } from './notices.mjs';
import { createStoreClient } from './storage.mjs';
import { checkReplicas, repairReplicas } from './replicas.mjs';
import { scanForSecrets } from './secretscan.mjs';

const RELEASE_BATCH = 1000;                  // 释放、认领一次最多 1,000 个（TapeStore §4.3、TapeRelay §6.3）
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const codeOf = (e) => String(e?.code ?? 'error').slice(0, 64);

/** 私钥：64 位十六进制（可以带 0x）或 32 字节；不对就报错（错误里不带私钥本身） */
function keyBytes(privateKey) {
  if (privateKey instanceof Uint8Array && privateKey.length === 32) return privateKey;
  if (typeof privateKey === 'string' && /^(0x)?[0-9a-fA-F]{64}$/.test(privateKey)) return fromHex(privateKey.replace(/^0x/, '').toLowerCase());
  return fail('bad-argument', 'privateKey 要是 64 位十六进制（可以带 0x）或 32 字节');
}

/**
 * account：电路名（例如 1.2.0，补成链上的完整写法；TapeRelay §3.2，D-634）；servers：这枚电路发现文件里的服务器名字（主机:端口，1～8 台）。
 * 签名四选一：auth（sessionAuth、walletAuth 的结果）、wallet（eip1193Wallet、keyWallet）、privateKey（持有人钱包的私钥）、
 * developerKey（开发者密钥，trk1_ 开头的一串，D-520：不给 account、servers 时从钥匙里取，servers 取钥匙里存文件用的那几个）。
 * 会话密钥能上传、认领、核对、补副本、查用量、看回收站、恢复；有 release 范围的才能删除。client：可选，createStoreClient() 的结果；fetch：可选。
 */
export function createTapeStore(options = {}) {
  let { account, servers, auth, wallet, privateKey, developerKey, client, fetch } = options;
  // 2026-11-15（第二轮产品审计第 2 条）：写了 developerKey: process.env.TAPERELAY_KEY 却没读到（直接 node 运行不读 .env）时，
  // 单独说是没读到开发者密钥，不报成「签名方式四选一」；给了别的签名方式的，空的 developerKey 当没给
  if (Object.hasOwn(options, 'developerKey') && (developerKey === undefined || developerKey === null || developerKey === '')) {
    if ([auth, wallet, privateKey].every((x) => x === undefined)) {
      fail('no-developer-key', NO_DEVELOPER_KEY_MESSAGE);   // 与 developerKeyAuth、serversOfKey 收到空的钥匙时同一句
    }
    developerKey = undefined;
  }
  if ([auth, wallet, privateKey, developerKey].filter((x) => x !== undefined).length !== 1) {
    fail('bad-argument', '签名方式四选一：auth（sessionAuth、walletAuth 的结果）、wallet（eip1193Wallet、keyWallet）、privateKey（持有人钱包的私钥）、'
      + 'developerKey（开发者密钥）；私钥和开发者密钥只在自己的后台用');
  }
  if (typeof account === 'string') account = normalizeCircuitInput(account) ?? account;   // 2026-11-15：电路名可以只写 1.2.0，这里补成链上的完整写法
  let devKeyInfo = null;
  if (developerKey !== undefined) {
    const k = describeDeveloperKey(developerKey);                   // 写法不对抛 bad-developer-key（错误里不带钥匙本身）
    devKeyInfo = k;
    account ??= k.account;
    servers ??= serversOfKey(developerKey);
    if (account !== k.account) fail('bad-argument', '开发者密钥是另一枚电路的');
    const outside = Array.isArray(servers) ? servers.filter((s) => !k.servers.includes(s)) : [];
    if (outside.length) fail('bad-argument', `开发者密钥用不了这几台（授权里没有）：${outside.join('、')}`);
  }
  if (!isAccount(account)) fail('bad-argument', 'account 要是电路的链上名字（例如 1.2.0，TapeRelay §3.2）');
  checkServers(servers);
  const a = auth ?? (developerKey !== undefined ? developerKeyAuth(developerKey) : walletAuth(wallet ?? keyWallet(keyBytes(privateKey)), account));
  if (a?.account !== account) fail('bad-argument', 'auth 是另一枚电路的');
  const c = client ?? createStoreClient({ ...(fetch ? { fetch } : {}), mirrors: 'auto' });   // 节点声明了读文件的镜像就从镜像读（2026-11-13）
  const list = [...servers];
  // 2026-11-15（UX 审计第五轮中 1）：用开发者密钥的，每个要签名的操作之前先看有效期，过期了直接报「开发者密钥 YYYY-MM-DD 已过期…」（developer-key-expired），不去问节点；
  // 节点回 delegation-invalid 的，说成「节点不认这把开发者密钥（过期、被吊销，或不是给这台节点的）」（上传失败汇总、删除、用量的结果里都带这句）
  const fresh = () => { if (devKeyInfo) checkDeveloperKeyExpiry(devKeyInfo); };
  // 2026-11-16（UX 审计第六轮）：会话授权、开发者密钥的叫法和缺权限的说法都在 devkey.mjs 的 refusedMessage；上传失败的原因（连不上等）由 uploadToServers 写成中文
  const refused = refusedMessage(a, 'objects');
  const withMessage = (x, text = refused) => (x.code === 'delegation-invalid' && text ? { ...x, message: `${text}（${x.server}）` } : x);
  const hashOf = (m) => (HEX64.test(String(m)) ? m : fail('bad-argument', '要给清单对象的哈希（64 位小写十六进制，upload 返回的 manifest）'));
  const objectsOf = (m) => fileObjects(c, list, 'manifest', hashOf(m));

  /** 清单：{ name, contentType, size, … }（读一个 16 KiB 以内的对象、按 Files §3 核对） */
  async function info(manifest) {
    const bytes = await readObject(c, list, hashOf(manifest), { maxBytes: MAX_MANIFEST });
    return parseManifest(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  }

  return {
    account,
    servers: list,
    client: c,
    /**
     * 上传公开文件（Uint8Array 或 Blob）：同时传各台，存好 2 台（只有 1 台时是 1 台）就返回，没存好的在后台接着重试（settled 给出最后的情况）。
     * 返回 { manifest（清单对象的哈希：以后读、核对、删除都用它）, name, contentType, size, stored, pending, failed, settled }；
     * 没存够抛 not-stored（错误上也带这几项）。
     * 2026-10-30（I-399 第 4 点）：上传之前先查有没有像密钥的东西（scanForSecrets，D-249）：查到了抛 secret-found（错误上带 findings：
     * 种类和行号，没有密钥本身），不上传；确认就是要公开的，给 allowSecrets: true
     */
    async upload(input, { name = '', contentType, onProgress, signal, allowSecrets = false } = {}) {
      if (!allowSecrets) {
        const sc = await scanForSecrets(input, { name });
        if (sc.findings.length) {
          throw Object.assign(new Error(`这个文件里有像密钥的东西（${sc.findings.map((f) => f.label + (f.line ? `，第 ${f.line} 行` : '')).join('；')}）：公开上传以后人人读得到，删了也收不回；确认就是要公开的，给 allowSecrets: true`),
            { code: 'secret-found', findings: sc.findings });
        }
      }
      fresh();
      const plan = await planPublicFile(input, { name, contentType, withManifest: true });
      const r = await uploadToServers(c, list, a, input, { plan, onProgress, signal });
      const out = { manifest: plan.manifestObject.sha256, name: plan.manifest.name, contentType: plan.manifest.contentType, size: plan.manifest.size,
        stored: r.ok, pending: r.pending, failed: r.failed, settled: r.settled };
      // 没存够：报错就是 uploadToServers 给的那句（按原因分开写哪几台没存上），例如「只存好 0 台，要 1 台；节点不认这把开发者密钥（…）：a.example:4246」
      if (!r.stored) throw Object.assign(new Error(r.message), { code: 'not-stored', ...out });
      return out;
    },
    info,
    /** 读回整个文件或 [start, end) 字节，逐块核对（一台不行换下一台）；返回 Uint8Array */
    async read(manifest, { start, end } = {}) {
      return readFile(c, list, await info(manifest), { start, end });
    },
    /** 逐台核对这个文件的对象是不是都记在这枚电路名下（只读）：{ objects（个数）, servers: { 名字: { ok, missing（缺几个）} 或 { ok: false, code }（没问成）} } */
    async check(manifest) {
      fresh();
      const objects = await objectsOf(manifest);
      const r = await checkReplicas(c, list, a, objects);
      return { objects: new Set(objects).size, servers: Object.fromEntries(list.map((s) => [s, r[s].missing === null ? { ok: false, code: r[s].code } : { ok: !r[s].missing.length, missing: r[s].missing.length }])) };
    },
    /** 补副本：缺的先认领，认领不到的从存全了的台读出再传（repairReplicas）；返回各台的 { repaired, claimed, failed, code? } */
    async repair(manifest) {
      fresh();
      const objects = await objectsOf(manifest);
      return repairReplicas(c, await checkReplicas(c, list, a, objects), a);
    },
    /**
     * 删除（在各台释放这个文件的对象，TapeStore §4.3；持有人的钱包，或带 release 范围的会话密钥、开发者密钥，D-520）。keep：这枚电路里还要留着的文件的清单哈希
     * （没有就写 []），它们用到的对象不释放。返回 { objects（释放了几个）, kept（因为 keep 留下几个）, released: [服务器…], failed: [{ server, code }] }；
     * 释放不成的那台下次再删。用会话密钥删的，在各台的回收站里至少留 7 天（TapeStore §4.5），restore 能找回
     */
    async remove(manifest, { keep } = {}) {
      // 2026-11-15（UX 审计第五轮低 1）：控制台里这一项叫「删除文件」
      if (a.delegationHeader && !a.scopes?.includes('release')) fail('no-release-scope', '这把开发者密钥没有「删除文件」权限：到控制台「密钥」另生成一把勾上「删除文件」的，或用钱包删');
      fresh();
      if (!Array.isArray(keep)) fail('bad-argument', '删之前要给 keep：这枚电路里还要留着的文件的清单哈希（没有就写 []）。内容相同的块只记一份，不给的话可能连带删掉别的文件用到的块');
      if (keep.includes(manifest)) fail('bad-argument', 'keep 里有要删的这个文件');
      const mine = [...new Set(await objectsOf(manifest))];
      const kept = new Set();
      for (const k of keep) for (const h of await objectsOf(k)) kept.add(h);
      const objects = mine.filter((h) => !kept.has(h));
      const released = [], failed = [];
      for (const s of list) {
        try {
          for (let i = 0; i < objects.length; i += RELEASE_BATCH) await c.release(s, a, objects.slice(i, i + RELEASE_BATCH));
          released.push(s);
        } catch (e) { failed.push(withMessage({ server: s, code: codeOf(e), ...(e?.code === 'developer-key-expired' ? { message: e.message } : {}) }, refusedMessage(a, 'release'))); }
      }
      return { objects: objects.length, kept: mine.length - objects.length, released, failed };
    },
    /** 各台的用量（TapeStore §5.1）：{ 名字: 用量 或 { error } } */
    async usage() {
      fresh();
      const r = await Promise.all(list.map((s) => c.usage(s, a).catch((e) => (codeOf(e) === 'delegation-invalid' && refused ? { error: codeOf(e), message: refused } : { error: codeOf(e) }))));
      return Object.fromEntries(list.map((s, i) => [s, r[i]]));
    },
    /** 列出这枚电路在一台上记着的对象（一页，TapeStore §4.4）：{ items, next? } */
    async objects({ server = list[0], cursor, limit } = {}) {
      fresh();
      return c.list(server, a, { cursor, limit });
    },
    /** 一台的回收站（一页，TapeStore §4.5，D-520）：用会话密钥删掉的、7 天之内的 { items: [{ sha256, releasedAt, sessionKey }], next? } */
    async recycleBin({ server = list[0], cursor, limit } = {}) {
      fresh();
      return c.released(server, a, { cursor, limit });
    },
    /**
     * 恢复（TapeStore §4.5：7 天之内认领回来，要配额够）。三选一：manifest（一个文件：读它的清单，认领它用到的全部对象）；
     * sessionKey（那把钥匙删掉的全部：逐台翻回收站，认领那把钥匙记下的）；all: true（回收站里的全部）。
     * 先请持有人撤销那把钥匙（TapeRelay §8.4），免得一边恢复一边又被删。返回 { servers: { 名字: { claimed, missing（服务器上已经没有的个数）} 或 { claimed, code }（没做完）} }
     */
    async restore({ manifest, sessionKey, all = false } = {}) {
      if ([manifest !== undefined, sessionKey !== undefined, all === true].filter(Boolean).length !== 1) fail('bad-argument', '恢复三选一：manifest、sessionKey、all: true');
      if (sessionKey !== undefined && !/^0x[0-9a-fA-F]{40}$/.test(String(sessionKey))) fail('bad-argument', 'sessionKey 要是 0x 加 40 位十六进制的地址');
      fresh();
      const fixed = manifest !== undefined ? [...new Set(await objectsOf(manifest))] : null;
      const want = sessionKey?.toLowerCase();
      const one = async (s) => {
        const out = { claimed: 0, missing: 0 };
        try {
          let objects = fixed;
          if (!objects) {
            const seen = new Set();
            let cursor;
            for (let pages = 0; ; pages++) {                       // 最多翻 1,000 页（100 万条），服务器一直给 next 也停得下来
              if (pages >= 1000) fail('too-many-pages', '回收站翻了 1,000 页还没完');
              const page = await c.released(s, a, { cursor, limit: RELEASE_BATCH });
              for (const it of page.items ?? []) if ((!want || String(it.sessionKey).toLowerCase() === want) && HEX64.test(String(it.sha256))) seen.add(it.sha256);
              if (!page.next) break;
              cursor = page.next;
            }
            objects = [...seen];
          }
          for (let i = 0; i < objects.length; i += RELEASE_BATCH) {
            const r = await c.claim(s, a, objects.slice(i, i + RELEASE_BATCH));
            out.claimed += r.claimed.length;
            out.missing += r.missing.length;
          }
          return out;
        } catch (e) { return { claimed: out.claimed, code: codeOf(e) }; }
      };
      const r = await Promise.all(list.map(one));
      return { servers: Object.fromEntries(list.map((s, i) => [s, r[i]])) };
    },
  };
}
