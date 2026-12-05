// TapeStore 客户端库（@tapestore/client 的入口；D-514、D-518、D-519）。2026-10-29 由主编写窗口从 index.mjs 分出（CHANGELOG 第 454 条）。
// 三层里的最上一层：长期保管（释放、列出、用量）、多家副本的核对和补齐、加密文件目录、付款合约（D-615 起只读和核对），以及给开发者的简单接口
// createTapeStore。建在 TapeRelay（taperelay.mjs）上：只引用它，它不引用这里。
// 2026-10-29（D-518、D-519）：释放、列出、用量从 createClient 挪出：createStoreClient（或 withStorage）给出带这三个接口的客户端；
// 同日（D-520）另有 released（回收站，TapeStore §4.5）
export { withStorage, createStoreClient } from './storage.mjs';
// 第 262 条（阶段 6，D-203、D-212）：核对副本、补缺的（同时传到几台的 uploadToServers 在 TapeRelay 一侧）
export { checkReplicas, repairReplicas } from './replicas.mjs';
// 第 152 条（阶段 3 第 2 步）：加密文件目录（TapeStore §7）
export {
  KNOWN_ENTRY_FIELDS, canon, directoryPadTarget, encodeDirectory, parseDirectory, checkOp, lastPerEnvelope, isEffective, applyChanges,
  rewriteDirectory, withoutApplied, readDirectory, createDirectoryUpdater,
} from './directory.mjs';
// 第 219 条（阶段 4，D-172、D-173、D-183）：BEM 付款合约。D-615：买套餐、运营方建套餐、托管的放出和领回（escrow.mjs）等辅助代码删了，
// 只留核对官方合约、读已付费的空间、付款前核对登记表的编号（2026-10-29 从 operators.mjs 挪到 payments.mjs）
export { PAYMENTS_SELECTORS, officialPayments, readPaid, payableOperator, confirmCircuit } from './payments.mjs';
// 2026-10-29（D-511 甲）：给开发者的简单接口
export { createTapeStore } from './tapestore-api.mjs';
