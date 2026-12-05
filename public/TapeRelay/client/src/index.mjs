// TapeRelay 客户端库（阶段 2 第 4 步，docs/STAGE2-TASK.md）。2026-10-11 由主编写窗口编写（CHANGELOG 第 90 条）。
// 2026-10-29（D-514、D-518、D-519，CHANGELOG 第 454 条）：分成两个包的入口 taperelay.mjs（@taperelay/client）、tapestore.mjs（@tapestore/client）；
// 这里把两者合起来给本仓库自己用（测试、示例），导出的名字与分包之前相同（SITE_CHAIN 2026-10-30 改成 SITE_CHAINS，D-522；2026-11-07 起身份是电路的名字、三条链都认，SITE_CHAINS 去掉了，D-634）。createClient 照旧带上 TapeStore 的释放、列出、
// 用量（等于 createStoreClient）；两个包里，@taperelay/client 的 createClient 不带这三个。
export * from './taperelay.mjs';
export * from './tapestore.mjs';
export { createStoreClient as createClient } from './tapestore.mjs';
