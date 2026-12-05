// TapeRelay 客户端库：存几台（TapeStore §3「存几台」，D-203、D-212；阶段 6，CHANGELOG 第 262 条）。
// 各台服务器之间不互相复制：存几台、补缺的都由客户端做。
// - 2026-10-29（D-518、D-519）：这一个文件是 TapeStore 的（核对、补副本要用列出）；同时传到几台的 uploadToServers 挪到 upload.mjs（TapeRelay：发文件时也用）。
// - checkReplicas：逐台核对一组对象是不是记在这个账号名下：列出自己名下的对象（TapeStore §4.4；会话密钥签，不弹钱包），给出每台缺哪些。
//   只读，不改服务器上的记录（第 276 条，D-223 改 D-214 的认领核对，I-207：认领会把删除没做完、或在别的设备删过的文件悄悄记回名下）；
// - repairReplicas：调用方问过用户之后才调用。缺的先在那台认领（那台上还有同样的内容就记回名下，不用传字节），认领不到的从
//   「这一次核对里有它」的别的台读出（client.getObject 核对哈希），原样上传到缺的各台（要那几台的授权）；几台都缺的同一个对象只读一次。
// 不读、不存任何私钥；加密文件的对象本来就是密文，补传时原样复制。
// 2026-10-22（UTC+8，TapeStore §3「几台算存好」，D-343）：uploadToServers 改为同时传各台，列了 2 台以上的有 2 台存好就返回、算存好；
// 没存好的在后台接着重试（只重试连不上、限流、读链失败、服务器出错这类暂时的），各台都有了结果时 settled 给出最后的情况。
// 第 409 条（I-351，D-471 甲）：uploadToServers 另收 retry（调用方自己决定暂时的错误之后等多久、还试不试，例如断网时等网络恢复）
// 和 signal（停下）；不给 retry 时照旧按 retryMs。
import { HEX64 } from './core.mjs';
import { errOf, checkServers } from './upload.mjs';

const CLAIM_BATCH = 1000;                    // 认领一次最多 1,000 个（TapeRelay §6.3）
const LIST_LIMIT = 1000;                     // 列出一页最多 1,000 个（TapeStore §4.4）
const MAX_PAGES = 10000;                     // 一台最多翻 10,000 页（1,000 万个对象）：服务器一直给新游标时停下，不当作「都齐」
const CURSOR = /^[A-Za-z0-9_-]{1,256}$/;      // 游标的写法（TapeStore §4.4）

const badReply = (message) => Object.assign(new Error(message), { code: 'bad-reply' });

/**
 * 逐台核对 objects 是不是记在这个账号名下：列出自己名下的对象（TapeStore §4.4，会话密钥签、不弹钱包；D-223），几台同时核对；每台按服务器给的
 * 游标一页一页地列（每页最多 1,000 个），要找的都找到了就停（不必列完）。只读：不认领、不上传，服务器上的记录一点不改（I-207）。
 * 不用认领核对：认领会把那台上还有的同样内容（删除没做完、在别的设备删过、别人存过）记回这个账号名下，删除就被悄悄撤销了。
 * 不用 HEAD 核对：HEAD 只说明那台上有这份内容，不说明记在这个账号名下（别人存过时也回「有」，那人删了就没了）。
 * 只问服务器记着没有、不读内容：服务器说记着、其实字节已丢失或损坏的，要到读的时候才发现（TapeRelay §6.2 一台不行换下一台）。
 * 代价：一台上这个账号的对象很多、要找的又在后面时，要翻很多页（每 1,000 个一次请求）。
 * 返回 { [服务器名字]: { missing: [哈希…] } }（只算问到的，列表里别的对象不管）；某一台核对不成（连不上、限流、回复格式不对、
 * 游标重复或翻页超过 maxPages 等）时那一台是 { missing: null, code, message }：不当作「都缺」，也不拿它当补传的来源。
 * auth：会话授权要包括这几台。
 */
export async function checkReplicas(client, servers, auth, objects, { maxPages = MAX_PAGES } = {}) {
  checkServers(servers);
  const list = [...new Set(objects)];
  if (!list.every((h) => HEX64.test(h))) throw new Error('对象地址要是 64 位小写十六进制');
  if (!Number.isInteger(maxPages) || maxPages < 1) throw new Error('maxPages 要是正整数');
  const one = async (server) => {
    try {
      const want = new Set(list);
      const cursors = new Set();
      let cursor, pages = 0;
      while (want.size) {
        if (++pages > maxPages) throw badReply(`列了 ${maxPages} 页还没列完`);
        const r = await client.list(server, auth, { cursor, limit: LIST_LIMIT });
        if (!Array.isArray(r?.items)) throw badReply('列出的回复里没有 items');
        for (const it of r.items) if (typeof it?.sha256 === 'string') want.delete(it.sha256);
        if (r.next === undefined || r.next === null) break;
        if (typeof r.next !== 'string' || !CURSOR.test(r.next) || cursors.has(r.next)) throw badReply('列出的回复里的游标不对（写法不对或重复）');
        cursors.add(r.next);
        cursor = r.next;
      }
      return { missing: list.filter((h) => want.has(h)) };
    } catch (e) {
      return { missing: null, ...errOf(e) };
    }
  };
  const results = await Promise.all(servers.map(one));
  return Object.fromEntries(servers.map((s, i) => [s, results[i]]));
}

/** 只关这一个对象的上传错误：那台下架了这个对象（TapeRelay §6.1，再上传回 taken-down），别的对象照补 */
const PER_OBJECT = new Set(['taken-down']);

/**
 * 按 checkReplicas 的结果补缺的（D-223：调用方要先问过用户，用户同意了才调用；补的会记进这个账号在那台的名下、算进用量）：
 * - 先认领：每台缺的按 1,000 个一批认领（TapeRelay §6.3）。那台上还有同样内容的（删除没做完、还在保存期限里，或别人存过）直接记回名下，
 *   不用传字节；认领出错（多半是空间不够、授权不对、连不上、限流）就停下、不再往那台补，剩下缺的记为 failed，code 是那次的错误码；
 * - 认领不到的再逐个对象补：从「这次核对里问成了、而且不缺它」或「刚认领到它」的台读出一次（getObject 核对哈希），原样上传到缺它的各台。
 *   读：一台读不出（连不上、哈希不符等）就换下一台，这一次补传里不再从它读；都读不出的，缺它的各台都记为 failed。核对不成的那台不当来源。
 *   传：往一台传失败，若只关这个对象（taken-down）就记下、接着补别的；否则就停下，同上。
 * auth：认领、上传要的授权（会话授权要包括这几台）。返回 { [服务器名字]: { repaired（认领到的加上传的）, claimed, failed: [哈希…], code? } }；
 * 没问成的那一台不补（code 照抄）。
 */
export async function repairReplicas(client, report, auth) {
  const servers = Object.keys(report ?? {});
  checkServers(servers);
  const missingOf = new Map(servers.filter((s) => Array.isArray(report[s]?.missing)).map((s) => [s, new Set(report[s].missing)]));
  for (const set of missingOf.values()) for (const h of set) if (!HEX64.test(h)) throw new Error('对象地址要是 64 位小写十六进制');
  const result = Object.fromEntries(servers.map((s) => [s, missingOf.has(s) ? { repaired: 0, claimed: 0, failed: [] } : { repaired: 0, claimed: 0, failed: [], code: String(report[s]?.code ?? 'not-checked').slice(0, 64) }]));
  // 一、认领
  const claimedOn = new Map(servers.map((s) => [s, new Set()]));
  for (const [s, set] of missingOf) {
    const want = [...set];
    try {
      for (let i = 0; i < want.length; i += CLAIM_BATCH) {
        const part = want.slice(i, i + CLAIM_BATCH);
        const r = await client.claim(s, auth, part);
        if (!Array.isArray(r?.missing)) throw badReply('认领的回复里没有 missing');
        const miss = new Set(r.missing);
        for (const h of part) if (!miss.has(h)) claimedOn.get(s).add(h);
      }
    } catch (e) {
      result[s].code = errOf(e).code;
    }
    result[s].claimed = result[s].repaired = claimedOn.get(s).size;
  }
  // 二、认领不到的：读出、上传
  const has = (src, sha) => missingOf.has(src) && (!missingOf.get(src).has(sha) || claimedOn.get(src).has(sha));
  const badSource = new Set();
  const all = [...new Set([...missingOf.values()].flatMap((set) => [...set]))];
  for (const sha of all) {
    const targets = servers.filter((s) => missingOf.has(s) && missingOf.get(s).has(sha) && !claimedOn.get(s).has(sha));
    if (!targets.length) continue;
    const live = targets.filter((s) => !result[s].code);
    for (const s of targets) if (result[s].code) result[s].failed.push(sha);       // 已经停下的台
    if (!live.length) continue;
    let bytes = null;
    for (const src of servers) {
      if (badSource.has(src) || !has(src, sha)) continue;
      try { bytes = await client.getObject(src, sha); break; } catch { badSource.add(src); }
    }
    for (const s of live) {
      if (!bytes) { result[s].failed.push(sha); continue; }
      try {
        await client.upload(s, auth, bytes);
        result[s].repaired++;
      } catch (e) {
        result[s].failed.push(sha);
        const { code } = errOf(e);
        if (!PER_OBJECT.has(code)) result[s].code = code;
      }
    }
  }
  return result;
}
