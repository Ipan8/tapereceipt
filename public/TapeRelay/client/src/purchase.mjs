// TapeRelay 客户端库：在运营商的发布站上买套餐、续费，把这家的服务器添进开发者的名片（前端第 5 步，D-683、D-690；docs/FRONTENDS-DESIGN.md 第二节）。
// 2026-11-08 由编写窗口编写。D-615 删掉的买套餐辅助代码照付款合约（contracts/src/TapeRelayPayments.sol，没改）重新写，只留发布站要用的：
// - 2026-11-08（D-706，合约第四版）：套餐分两种类型（kind：存储 0、消息 1），readPackage 带 kind 和 quota（存储是字节、消息是每天条数）；
//   readHoldings 另读消息额度（quotaOfKind）；买、续费、持有和类型无关。
// - 读：这家运营方的套餐（packageIdsOf + getPackage，翻页）、套餐的币能不能用（isTokenAllowed）、币的名字和小数位（ERC-20 的 symbol、decimals；
//   address(0) 是这条链的原生币）、运营方的收款地址（getOperator）、开发者在这家的持有（holdingsOf）和有效空间（quotaOf）、
//   ERC-20 的授权额度和余额（allowance、balanceOf）。付款合约的 TapeKit 内核读法见 kernelChain。
// - 买：planPurchase 先算出要发几笔、每笔做什么（ERC-20 授权额度不够时先 approve 正好 price；原生币带正好 price 的 value），页面把摘要给用户看、
//   用户确认了才逐笔发（executePurchase）；不替用户决定。同一个套餐再买就是续费（合约把到期时间往后加）。
// - 名片：addServers 在原来的发现文件上只追加这家的服务器（原有的服务器、顺序、加密公钥原样保留；已经有的不重复；超过 8 台停下）。
// 付款合约地址、运营方编号一律经 payments.mjs 的 officialPayments 核对过才用（TapeStore §5.3：只认官方公布的合约）。
// chain：{ call({ to, data }) → 返回数据（0x 开头的十六进制） }；executePurchase 另要 send({ to, data, value })（浏览器里由钱包发，console/wallet.mjs 的 walletChain）。
// 不碰私钥；返回给页面的数字都是 BigInt（金额）或 Number（时间、天数）。
import { encodeCall, decodeResult } from '../../../TapeKit/kernel/src/abi.js';
import { selectorOf, isAccount, utf8, normalizeCircuitInput } from './core.mjs';
import { parseDiscovery, discoveryJson, serverEntryOf } from './discovery.mjs';
import { KIND_STORAGE, KIND_MESSAGING } from './payments.mjs';

export { KIND_STORAGE, KIND_MESSAGING };

export const NATIVE = '0x0000000000000000000000000000000000000000';
export const MAX_SERVERS = 8;                                    // 发现文件最多 8 台（TapeRelay §4.3）
const PAGE = 100, MAX_PACKAGES = 500;                            // packageIdsOf 一页最多 100 个；最多列 500 个套餐
export const PURCHASE_SELECTORS = Object.freeze({
  packageIdsOf: selectorOf('packageIdsOf(uint64,uint256,uint256)'),
  getPackage: selectorOf('getPackage(uint64)'),
  getOperator: selectorOf('getOperator(uint64)'),
  tokensOf: selectorOf('tokensOf(uint64)'),
  isTokenAllowed: selectorOf('isTokenAllowed(address)'),
  holdingsOf: selectorOf('holdingsOf(uint64,string)'),
  quotaOf: selectorOf('quotaOf(uint64,string)'),
  quotaOfKind: selectorOf('quotaOfKind(uint64,string,uint8)'),
  buy: selectorOf('buy(uint64,string)'),
  allowance: selectorOf('allowance(address,address)'),
  approve: selectorOf('approve(address,uint256)'),
  balanceOf: selectorOf('balanceOf(address)'),
  symbol: selectorOf('symbol()'),
  decimals: selectorOf('decimals()'),
});
/** 三条链的原生币（TapeRelay §3.1） */
const NATIVE_SYMBOL = Object.freeze({ 56: 'BNB', 196: 'OKB', 8453: 'ETH' });
const S = PURCHASE_SELECTORS;
/** 抛 { code, message（中文）, data（给调用方按语言写说明用的数据，可以没有） }；2026-11-15（UX 审计第三轮）起带 data，页面按 code 和 data 写中英文，不必拿 message 原文 */
function fail(code, message, data = undefined) { const e = new Error(message); e.code = code; if (data !== undefined) e.data = data; throw e; }
const lower = (a) => String(a).toLowerCase();

/** TapeKit 内核读一条链（多家节点一致才算）的 chain：{ call }；读到回滚抛 code 为 revert 的错 */
export function kernelChain(kernel, chainId) {
  const rpc = kernel.rpc.forChain(Number(chainId));
  return {
    async call({ to, data }) {
      const [r] = await rpc.calls([{ to, data }], 'latest');
      if (r?.revert) fail('revert', '合约拒绝了这次读取');
      if (!r?.ok || typeof r.value !== 'string') fail('chain', '读链没有成功');
      return r.value;
    },
  };
}

// ---- 动态数组（TapeKit 的 decodeResult 不认 uint64[]、tuple[]）：按 ABI 规矩逐字读，越界就抛错
function wordsOf(hexStr) {
  const h = String(hexStr).replace(/^0x/, '');
  if (h.length % 64 !== 0 || !/^[0-9a-fA-F]*$/.test(h)) fail('bad-reply', '合约回的数据写法不对');
  return Array.from({ length: h.length / 64 }, (_, i) => BigInt(`0x${h.slice(i * 64, i * 64 + 64)}`));
}
/** 头部第 at 个字是偏移量、指向「长度 + 每项 width 个字」的数组 → [[字…], …] */
function arrayAt(w, at, width) {
  const off = w[at];
  if (off === undefined || off % 32n !== 0n) fail('bad-reply', '合约回的数组写法不对');
  const i = Number(off / 32n), n = w[i];
  if (n === undefined || n > 10_000n || i + 1 + Number(n) * width > w.length) fail('bad-reply', '合约回的数组长度不对');
  return Array.from({ length: Number(n) }, (_, k) => w.slice(i + 1 + k * width, i + 1 + (k + 1) * width));
}
const addrOf = (x) => `0x${x.toString(16).padStart(40, '0')}`;

/**
 * 一个套餐：{ id, operatorId, kind（KIND_STORAGE 或 KIND_MESSAGING）, quota（BigInt：存储是字节、消息是每天条数）, quotaBytes（存储的字节，消息套餐为 0n）,
 * messagesPerDay（消息套餐每天的条数，存储套餐为 0）, duration（秒）, active, price（BigInt，最小单位）, token（小写地址；原生币是 NATIVE） }。
 * 合约第四版以前的回复没有第 7 项（kind）：按存储算；kind 不认识的抛 bad-reply。
 */
export async function readPackage(chain, contract, id) {
  const out = await chain.call({ to: contract, data: encodeCall(S.getPackage, ['uint256'], [BigInt(id)]) });
  const [operatorId, quota, duration, active, price, token] = decodeResult(['uint', 'uint', 'uint', 'bool', 'uint', 'address'], out);
  const w = wordsOf(out), kind = w.length >= 7 ? Number(w[6]) : KIND_STORAGE;
  if (kind !== KIND_STORAGE && kind !== KIND_MESSAGING) fail('bad-reply', '套餐类型不认识');
  return { id: String(id), operatorId: String(operatorId), kind, quota, quotaBytes: kind === KIND_STORAGE ? quota : 0n,
    messagesPerDay: kind === KIND_MESSAGING ? (quota > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(quota)) : 0,
    duration: Number(duration), active, price, token: lower(token) };
}

/**
 * 这家运营方建过的套餐（含已停售的，按建的先后），每个另带 allowed（这种币现在能不能用）。payments：officialPayments 核对过的 { chain, contract, operator }。
 * 套餐的运营方编号对不上的（合约不该这样回）一律丢掉。
 */
export async function readPackages(chain, payments) {
  const list = [];
  for (let offset = 0; offset < MAX_PACKAGES; offset += PAGE) {
    const out = await chain.call({ to: payments.contract, data: encodeCall(S.packageIdsOf, ['uint256', 'uint256', 'uint256'], [BigInt(payments.operator), BigInt(offset), BigInt(PAGE)]) });
    const w = wordsOf(out);
    const total = Number(w[0] ?? 0n);
    const ids = arrayAt(w, 1, 1).map(([x]) => x);
    for (const id of ids) list.push(await readPackage(chain, payments.contract, id));
    if (!ids.length || offset + ids.length >= total) break;
  }
  const allowed = new Map();
  for (const t of new Set(list.map((p) => p.token))) {
    const out = await chain.call({ to: payments.contract, data: encodeCall(S.isTokenAllowed, ['address'], [t]) });
    allowed.set(t, decodeResult(['bool'], out)[0]);
  }
  return list.filter((p) => p.operatorId === String(payments.operator)).map((p) => ({ ...p, allowed: allowed.get(p.token) === true }));
}

/**
 * 币：原生币 { native: true, symbol, decimals: 18 }；ERC-20 读 symbol、decimals（读不到 decimals 的按 18 并标 unsure）。
 * 2026-11-15（UX 审计第三轮）：读不到 symbol 的（不认识的链上的原生币也一样）symbol 给空字符串、另标 noSymbol: true，由页面按语言写「代币」/ token，
 * 库里不写死中文
 */
export async function readToken(chain, token, chainId) {
  if (lower(token) === NATIVE) { const symbol = NATIVE_SYMBOL[Number(chainId)] ?? ''; return { address: NATIVE, native: true, symbol, noSymbol: !symbol, decimals: 18 }; }
  let symbol = '', decimals = 18, unsure = false;
  try { symbol = decodeResult(['string'], await chain.call({ to: token, data: S.symbol }))[0].replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, 16) || symbol; } catch { /* 有的币没有 symbol */ }
  try { decimals = Number(decodeResult(['uint'], await chain.call({ to: token, data: S.decimals }))[0]); if (decimals > 36) fail('bad-reply', 'decimals 太大'); } catch { decimals = 18; unsure = true; }
  return { address: lower(token), native: false, symbol, noSymbol: !symbol, decimals, unsure };
}

/** 运营方的管理钱包和收款地址（给人看「钱最后给谁」） */
export async function readOperator(chain, payments) {
  const out = await chain.call({ to: payments.contract, data: encodeCall(S.getOperator, ['uint256'], [BigInt(payments.operator)]) });
  const [manager, payout] = decodeResult(['address', 'address', 'address'], out);
  return { manager: lower(manager), payout: lower(payout) };
}

/**
 * 开发者（circuit：链上名字）在这家买过的套餐：[{ packageId, expiresAt（Unix 秒） }]（含已到期、还没被占用的）和现在有效的空间 { quotaBytes, nextExpiry }；
 * D-706 另有消息套餐 { messagesPerDay, messagesNextExpiry }（合约没有 quotaOfKind 时按 0）。持有的每项属于哪种看 readPackage 的 kind。
 */
export async function readHoldings(chain, payments, circuit) {
  if (typeof circuit === 'string') circuit = normalizeCircuitInput(circuit) ?? circuit;   // 可以只写 1.2.0
  if (!isAccount(circuit)) fail('bad-circuit', '电路的名字不对（要规范的链上名字，例如 1.2.0）', { circuit: String(circuit) });
  const h = wordsOf(await chain.call({ to: payments.contract, data: encodeCall(S.holdingsOf, ['uint256', 'string'], [BigInt(payments.operator), circuit]) }));
  const holdings = arrayAt(h, 0, 4).map(([packageId, expiresAt]) => ({ packageId: String(packageId), expiresAt: Number(expiresAt) }));
  const [quotaBytes, nextExpiry] = decodeResult(['uint', 'uint'], await chain.call({ to: payments.contract, data: encodeCall(S.quotaOf, ['uint256', 'string'], [BigInt(payments.operator), circuit]) }));
  let messagesPerDay = 0, messagesNextExpiry = 0;
  try {
    const [m, mx] = decodeResult(['uint', 'uint'], await chain.call({ to: payments.contract, data: encodeCall(S.quotaOfKind, ['uint256', 'string', 'uint256'], [BigInt(payments.operator), circuit, BigInt(KIND_MESSAGING)]) }));
    messagesPerDay = m > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(m);
    messagesNextExpiry = Number(mx);
  } catch (e) { if (e?.code !== 'revert') throw e; }
  return { holdings, quotaBytes, nextExpiry: Number(nextExpiry), messagesPerDay, messagesNextExpiry };
}

/** 金额（最小单位，BigInt）→ 给人看的十进制字符串（去掉末尾的 0，最多 decimals 位小数） */
export function formatAmount(amount, decimals) {
  const a = BigInt(amount), d = BigInt(decimals), base = 10n ** d;
  const whole = a / base, frac = (a % base).toString().padStart(Number(d), '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : `${whole}`;
}

/**
 * 买（或续）一个套餐要发的交易，先算出来给用户看。pkg：readPackages 的一项；circuit：开发者的链上名字；buyer：付款的钱包地址；token：readToken 的结果。
 * 返回 { steps: [{ kind: 'approve' | 'buy', to, data, value（BigInt）, amount（BigInt）, token }], price, spender }；
 * 套餐停售、币不能用、运营方编号对不上、ERC-20 余额不够都抛错（不发任何交易）。原生币的余额由钱包自己核对。
 * 2026-11-15（UX 审计第三轮）：错误带 code 和 data，页面按语言写说明（message 照旧是中文）：
 * - bad-circuit：{ circuit }；wrong-operator：{ operator（这家）, pkgOperator（套餐的） }；not-for-sale、token-not-allowed：{ packageId, token }；
 *   bad-token：{ token（给的）, want（套餐收的） }；
 * - balance-low：{ need、have（BigInt，最小单位）, needText、haveText（formatAmount 写好的十进制）, symbol（读不到是空字符串）, decimals, token（地址） }。
 */
export async function planPurchase({ chain, payments, pkg, circuit, buyer, token }) {
  if (typeof circuit === 'string') circuit = normalizeCircuitInput(circuit) ?? circuit;   // 可以只写 1.2.0；合约里记的是补全以后的完整写法
  if (!isAccount(circuit)) fail('bad-circuit', '电路的名字不对（要规范的链上名字，例如 1.2.0）', { circuit: String(circuit) });
  if (pkg.operatorId !== String(payments.operator)) fail('wrong-operator', '这个套餐不是这家运营商的', { operator: String(payments.operator), pkgOperator: String(pkg.operatorId) });
  if (!pkg.active) fail('not-for-sale', '这个套餐已经停售', { packageId: String(pkg.id), token: pkg.token });
  if (!pkg.allowed) fail('token-not-allowed', '这个套餐收的币现在不能用', { packageId: String(pkg.id), token: pkg.token });
  if (lower(token.address) !== pkg.token) fail('bad-token', '币和套餐对不上', { token: lower(token.address), want: pkg.token });
  const price = BigInt(pkg.price);
  const buy = { kind: 'buy', to: payments.contract, data: encodeCall(S.buy, ['uint256', 'string'], [BigInt(pkg.id), circuit]), value: token.native ? price : 0n, amount: price, token };
  if (token.native) return { steps: [buy], price, spender: payments.contract };
  const [balance] = decodeResult(['uint'], await chain.call({ to: token.address, data: encodeCall(S.balanceOf, ['address'], [buyer]) }));
  if (balance < price) {
    const needText = formatAmount(price, token.decimals), haveText = formatAmount(balance, token.decimals), symbol = token.symbol ?? '';
    fail('balance-low', `钱包里的${symbol ? ` ${symbol} ` : '币'}不够：要 ${needText}，只有 ${haveText}`,
      { need: price, have: balance, needText, haveText, symbol, decimals: token.decimals, token: lower(token.address) });
  }
  const [allowance] = decodeResult(['uint'], await chain.call({ to: token.address, data: encodeCall(S.allowance, ['address', 'address'], [buyer, payments.contract]) }));
  const steps = allowance >= price ? [buy]
    : [{ kind: 'approve', to: token.address, data: encodeCall(S.approve, ['address', 'uint256'], [payments.contract, price]), value: 0n, amount: price, token }, buy];
  return { steps, price, spender: payments.contract };
}

/** 照 planPurchase 的结果逐笔发（chain.send({ to, data, value })）；onStep(第几笔, 一共几笔, 那一笔)；一笔失败就停下抛错（之前发出的不撤回） */
export async function executePurchase({ chain, plan, onStep = () => {} }) {
  const done = [];
  for (const [i, s] of plan.steps.entries()) {
    onStep(i + 1, plan.steps.length, s);
    done.push(await chain.send({ to: s.to, data: s.data, value: s.value }));
  }
  return done;
}

/**
 * 把这家的服务器（names：服务器名字「主机:端口」，例如 /v1/info 的 servers 里存文件的那几个）添进开发者的名片。
 * 现在的名片二选一：text（链上的发现文件，字符串或字节）或 current（readDiscovery 读出的 { servers, serverNames, encryptionKey }）；都不给（null）是还没有名片。
 * account：开发者的链上名字。
 * 原有的服务器、顺序、加密公钥原样保留，只在后面追加还没有的；已经全在就返回 { changed: false }。
 * 返回 { changed, bytes（要写上链的发现文件，changed 为假时为 null）, before（原来几台）, added（追加的服务器名字） }；
 * 原来的发现文件不合规矩抛 bad-discovery；加上之后超过 8 台抛 too-many-servers（一台都不加）。
 */
export function addServers({ text = null, current = null, account, names }) {
  const want = [...new Set(names.map((n) => String(n).toLowerCase()))];
  if (!want.length) fail('no-servers', '没有要添的服务器');
  const entries = want.map((n) => ({ name: n, entry: serverEntryOf(n) }));
  let servers = [], encryptionKey = null, have = new Set();
  if (text !== null || current !== null) {
    const d = text !== null ? parseDiscovery(text, account) : current;
    servers = d.servers;
    encryptionKey = d.encryptionKey;
    have = new Set(d.serverNames);
  }
  const add = entries.filter((e) => !have.has(e.name));
  if (!add.length) return { changed: false, bytes: null, before: servers.length, added: [] };
  if (servers.length + add.length > MAX_SERVERS) fail('too-many-servers', `名片里已经有 ${servers.length} 台服务器，再添 ${add.length} 台就超过 ${MAX_SERVERS} 台了：先在名片里去掉不用的，再回来添`);
  const next = [...servers, ...add.map((e) => e.entry)];
  return { changed: true, bytes: utf8(discoveryJson({ account, servers: next, encryptionKey })), before: servers.length, added: add.map((e) => e.name) };
}
