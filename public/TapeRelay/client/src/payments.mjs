// TapeRelay 客户端库：BEM 付款合约（TapeStore §6、TapeStore §5.3；D-172、D-173、D-183；合约 contracts/src/TapeRelayPayments.sol）。
// 2026-10-13 由主编写窗口编写（CHANGELOG 第 219 条）。
// - officialPayments：/v1/info 里的 pricing.payments 只当线索；**付款之前必须核对就是官方公布的合约**（TapeStore §5.3），对不上就不给用
//   （不显示套餐、不付款）。官方的合约地址由调用方传入（客户端钉住的配置；合约还没部署时为 null，一律不给用）；
//   核对的是付款合约本身；合约里登记的 BEM 地址、抽成比例和收款地址都从这个合约读，不信服务器说的；
// - 读：这枚电路在这家运营方处已付费的空间（quotaOf）；付款前核对登记表的运营方编号（payableOperator）、确认电路存在（confirmCircuit）。
// - D-639（2026-11-07）：付款合约按电路的链上名字记（quotaOf(运营方编号, 名字)），不再要链号和容器地址；合约只粗查名字的格式，
//   电路是否存在由应用付款前确认（confirmCircuit，TapeStore §6）。
// - D-615（2026-11-07）：买套餐（一个、几个一起）、运营方登记和建套餐、读套餐和授权额度、币的名字和金额的写法，以及托管的放出、领回
//   （原来的 escrow.mjs）这些客户端辅助代码都删了，合约部署时照当时的需要再写；合约本身没改。
// chain：{ call({ to, data }) → 返回数据（0x 开头的十六进制） }。ABI 的编解码用 TapeKit 内核的 abi.js（只引用，D-090）。
import { encodeCall, decodeResult } from '../../../TapeKit/kernel/src/abi.js';
import { isAccount, chainOf, selectorOf, normalizeCircuitInput } from './core.mjs';
import { officialOn } from './registry.mjs';

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
export const PAYMENTS_SELECTORS = Object.freeze({
  quotaOf: selectorOf('quotaOf(uint64,string)'),
  quotaOfKind: selectorOf('quotaOfKind(uint64,string,uint8)'),   // 合约第四版（D-706）：按套餐类型读
});
/** 套餐类型（合约第四版，D-706）：存储（额度是字节）、消息（额度是每天能交出的通知条数） */
export const KIND_STORAGE = 0;
export const KIND_MESSAGING = 1;
const U64 = (1n << 64n) - 1n;
function fail(code, message) { const e = new Error(message); e.code = code; throw e; }

/**
 * pricing：/v1/info 的 pricing；official：官方公布的付款合约（2026-10-30，D-523：每条链一项的表 [{ chain, contract }, …]；没有时为 null；
 * 2026-11-07（D-640，清10）起 pricing.payments 和 official 都只认列表，原来照收的一个对象不再收）；
 * chain：付款合约所在的链（CAIP-2，默认 BNB）：只用这条链的那一项（一般就是电路所在的链）。
 * 返回 { ok: true, payments } 或 { ok: false, reason }（none：这家在这条链上没写；malformed；no-official：官方在这条链上没有；not-official）。
 * 只有 chain、contract 都与官方的相同才 ok（TapeStore §5.3 的「必须」）。
 */
export function officialPayments(pricing, official, chain = 'eip155:56') {
  const raw = pricing?.payments;
  if (raw === undefined || raw === null) return { ok: false, reason: 'none' };
  if (!Array.isArray(raw)) return { ok: false, reason: 'malformed' };
  const list = raw;
  const p = list.find((e) => isObj(e) && e.chain === chain);
  if (!p) return { ok: false, reason: list.every((e) => isObj(e) && typeof e.chain === 'string') ? 'none' : 'malformed' };
  if (typeof p.contract !== 'string' || typeof p.operator !== 'string' || !/^[1-9][0-9]{0,19}$/.test(p.operator) || BigInt(p.operator) > U64) {
    return { ok: false, reason: 'malformed' };
  }
  const o = officialOn(official, chain);
  if (!o) return { ok: false, reason: 'no-official' };
  if (p.contract !== o.contract) return { ok: false, reason: 'not-official' };
  return { ok: true, payments: { chain: p.chain, contract: p.contract, operator: p.operator } };
}

/** 这枚电路（account：链上名字）在这家运营方处现在有效的已付费空间（字节，BigInt）和最早的到期时间（Unix 秒，没有为 0） */
export async function readPaid(chain, payments, account) {
  if (typeof account === 'string') account = normalizeCircuitInput(account) ?? account;   // 可以只写 1.2.0
  if (!isAccount(account)) fail('bad-address', '电路名不对，例如 1.2.0');
  const out = await chain.call({ to: payments.contract, data: encodeCall(PAYMENTS_SELECTORS.quotaOf, ['uint256', 'string'], [BigInt(payments.operator), account]) });
  const [quotaBytes, nextExpiry] = decodeResult(['uint', 'uint'], out);
  return { quotaBytes, nextExpiry: Number(nextExpiry) };
}

/** D-706：这枚电路在这家运营方处现在有效的消息套餐额度（每天的通知条数，Number；没买为 0）和其中最早的到期时间（Unix 秒，没有为 0） */
export async function readPaidMessages(chain, payments, account) {
  if (typeof account === 'string') account = normalizeCircuitInput(account) ?? account;   // 可以只写 1.2.0
  if (!isAccount(account)) fail('bad-address', '电路名不对，例如 1.2.0');
  const out = await chain.call({ to: payments.contract, data: encodeCall(PAYMENTS_SELECTORS.quotaOfKind, ['uint256', 'string', 'uint256'], [BigInt(payments.operator), account, BigInt(KIND_MESSAGING)]) });
  const [perDay, nextExpiry] = decodeResult(['uint', 'uint'], out);
  return { perDay: perDay > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(perDay), nextExpiry: Number(nextExpiry) };
}

/** 读链确认电路存在时，算作「存在、可以付款」的状态（TapeKit 内核 resolve 的状态码）：容器开没开通、开通费付没付都不影响买空间 */
const PAYABLE_STATUSES = Object.freeze(['ok', 'unpaid', 'not-opened']);

/**
 * D-639（TapeStore §6）：付款之前确认这枚电路存在。付款合约只粗查名字的格式、不查电路在不在：写成不存在的 #ID 或处理器，钱就付到一个没人用的名字上。
 * kernel：TapeKit 内核（resolve(名字, { chainId }) 照 TAP-10 §4.2 读链）。返回 { ok, status }：
 * 状态是 ok、unpaid、not-opened 才 ok；no-such-cpu、no-such-token、not-tapeout（不存在）、blocked、store-changed（不付）和名字不规范都不 ok；
 * 读不到时抛出内核的错误（调用方不要付款）。
 * 2026-11-15（UX 审计第四轮）：name 可以只写 1.2.0，补成链上的完整写法；返回值另带 circuit（补全后的名字，认不出的为 null），付款时用它。
 */
export async function confirmCircuit(kernel, name) {
  if (typeof name === 'string') name = normalizeCircuitInput(name) ?? name;
  if (!isAccount(name)) return { ok: false, status: 'bad-address', circuit: null };
  const res = await kernel.resolve(name, { chainId: chainOf(name) });
  const status = typeof res?.status === 'string' ? res.status : null;
  return { ok: PAYABLE_STATUSES.includes(status), status, circuit: name };
}

/**
 * 第 308 条（TapeRelay §10.3，D-201；2026-10-29 从 operators.mjs 挪来，D-518）：付款之前核对：登记表的这一项写了运营方编号，而且与付款合约的位置（officialPayments 给的 payments.operator）相同。
 * 返回 { ok, reason }；没写编号的（旧的登记表）不得付款。
 */
export function payableOperator(op, payments) {
  // 2026-10-30（D-523）：编号各链不同，比的是付款合约那条链上的（登记表的 operatorIds；BNB 另认 operatorId）
  const chain = payments?.chain ?? 'eip155:56';
  // BNB 上以 operatorId 为准（parseOperatorList 给的两项是同一个；调用方改过 operatorId 的照它）
  const id = chain === 'eip155:56' && op?.operatorId !== undefined ? op.operatorId : op?.operatorIds?.[chain];
  if (!id) return { ok: false, reason: `登记表里这一项没写它在 ${chain} 上的运营方编号：不能经付款合约给它付款（TapeRelay §10.3）` };
  if (String(payments?.operator) !== id) return { ok: false, reason: `登记表的运营方编号（${id}）与它写的付款合约里的编号（${payments?.operator}）不同：不付款` };
  return { ok: true, reason: null };
}
