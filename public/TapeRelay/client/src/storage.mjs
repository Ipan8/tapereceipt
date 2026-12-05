// TapeStore 客户端：长期保管的几个接口（D-518、D-519）。2026-10-29 由主编写窗口从 client.mjs 挪出（CHANGELOG 第 454 条），写法不变。
// 上传、认领、读取对象是 TapeRelay 的（client.mjs）；释放、列出、用量是 TapeStore 的，用 client.request 发。
// withStorage(client) 给 createClient() 的结果加上 release、list、usage；createStoreClient 一步做好。
// 同日（D-520，TapeStore §4.5）：加 released（列出回收站）；释放另收带 release 范围的会话密钥（开发者密钥）。
import { utf8 } from './core.mjs';
import { createClient } from './client.mjs';

const jsonBody = (v) => utf8(JSON.stringify(v));

/** 给 client（client.mjs 的 createClient()）加上 TapeStore 的三个接口，返回新的对象（不改原来的） */
export function withStorage(client) {
  return {
    ...client,
    /** 释放（TapeStore §4.3）：auth 用 walletAuth（持有人的钱包直接签），或带 release 范围的会话密钥（D-520，用它释放的进回收站）；别的服务器回 delegation-invalid */
    async release(name, auth, objects) { await client.request(name, { method: 'POST', path: '/v1/objects/release', body: jsonBody({ objects }), auth }, [204]); },
    /** TapeStore §4.4：一页 */
    async list(name, auth, { cursor, limit } = {}) {
      const q = new URLSearchParams({ account: auth.account });
      if (limit) q.set('limit', String(limit));
      if (cursor) q.set('cursor', cursor);
      return (await client.request(name, { path: '/v1/objects', query: q.toString(), auth })).json;
    },
    /** TapeStore §5.1 */
    usage: async (name, auth) => (await client.request(name, { path: `/v1/usage/${auth.account}`, auth })).json,
    /** TapeStore §4.5 回收站的一页（D-520）：{ items: [{ sha256, releasedAt, sessionKey }], next? }；服务器的 features 要有 recycle-bin（D-537） */
    async released(name, auth, { cursor, limit } = {}) {
      const q = new URLSearchParams({ account: auth.account });
      if (limit) q.set('limit', String(limit));
      if (cursor) q.set('cursor', cursor);
      return (await client.request(name, { path: '/v1/objects/released', query: q.toString(), auth })).json;
    },
  };
}

/** createClient 加上 TapeStore 的接口；参数同 createClient */
export const createStoreClient = (opts) => withStorage(createClient(opts));
