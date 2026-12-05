// TapeReceipt — static file server (no backend logic).
// Serves public/ plus the vendored TapeRelay client library, TapeKit
// kernel, and @noble packages, mirroring the URL layout the official
// TapeRelay chat example uses (examples/static.mjs, MIT):
//   /                              -> public/
//   /TapeRelay/client/src/         -> public/TapeRelay/client/src/
//   /TapeRelay/spec/               -> public/TapeRelay/spec/ (constants.json)
//   /TapeKit/kernel/src/           -> public/TapeKit/kernel/src/
//   /vendor/noble-*/               -> node_modules/@noble/* (else public/vendor/*)
// The client library's relative imports (../../spec/constants.json and
// ../../../TapeKit/kernel/src/) resolve unchanged under this layout.
// Usage: node server.mjs [--port 8282]; open http://127.0.0.1:8282/
import { createServer } from 'node:http';
import { readFileSync, realpathSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, extname, sep, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)));
const PUBLIC = join(ROOT, 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};
const STATIC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "frame-ancestors 'none'",
  'Cache-Control': 'no-store',
};

// @noble lives in node_modules once installed; the browser copy (for
// deployment) lives under public/vendor/. Prefer node_modules.
function nobleDir(pkg) {
  const fromModules = join(ROOT, 'node_modules', '@noble', pkg);
  if (existsSync(join(fromModules, 'package.json'))) return fromModules;
  return join(PUBLIC, 'vendor', `noble-${pkg}`);
}

const MAP = [
  ['/vendor/noble-hashes/', nobleDir('hashes'), (n) => !n.split('/').includes('src')],
  ['/vendor/noble-curves/', nobleDir('curves'), (n) => !n.split('/').includes('src')],
  ['/vendor/noble-ciphers/', nobleDir('ciphers'), (n) => !n.split('/').includes('src')],
  ['/TapeRelay/client/src/', join(PUBLIC, 'TapeRelay', 'client', 'src')],
  ['/TapeRelay/spec/', join(PUBLIC, 'TapeRelay', 'spec'), (n) => n === 'constants.json'],
  ['/TapeKit/kernel/src/', join(PUBLIC, 'TapeKit', 'kernel', 'src')],
  ['/', PUBLIC, (n) => !n.startsWith('TapeRelay/') && !n.startsWith('TapeKit/') && !n.startsWith('vendor/')],
];

function pageHtml(file) {
  const html = readFileSync(file, 'utf8');
  const m = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html);
  if (!m || !html.includes('__IMPORTMAP_HASH__')) {
    throw new Error(`${file}: must contain an import map and __IMPORTMAP_HASH__ in the CSP`);
  }
  return html.replace('__IMPORTMAP_HASH__', `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
}

const bodyOf = (file) => (extname(file) === '.html' ? Buffer.from(pageHtml(file), 'utf8') : readFileSync(file));

function lookup(urlPath) {
  const path = urlPath.endsWith('/') ? `${urlPath}index.html` : urlPath;
  for (const [prefix, dir, keep] of MAP) {
    if (!path.startsWith(prefix)) continue;
    const rel = path.slice(prefix.length);
    if (keep && !keep(rel)) return null;
    let file;
    try { file = realpathSync(join(dir, rel)); } catch { return null; }
    if (!file.startsWith(realpathSync(dir) + sep) || !statSync(file).isFile() || !TYPES[extname(file)]) return null;
    return { type: TYPES[extname(file)], body: bodyOf(file) };
  }
  return null;
}

export function startServer({ port = 8282, host = '127.0.0.1' } = {}) {
  const server = createServer((req, res) => {
    let path = null;
    try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { /* bad url */ }
    const f = path && (req.method === 'GET' || req.method === 'HEAD') ? lookup(path) : null;
    const body = f ? (req.method === 'HEAD' ? Buffer.alloc(0) : f.body) : Buffer.from('not found');
    res.writeHead(f ? 200 : 404, { ...STATIC_HEADERS, 'Content-Type': f ? f.type : 'text/plain; charset=utf-8', 'Content-Length': String(f ? body.length : body.length) });
    res.end(body);
  });
  return new Promise((ok, no) => {
    server.once('error', no);
    server.listen(port, host, () => ok(server));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--port');
  const server = await startServer({ port: i >= 0 ? Number(process.argv[i + 1]) : 8282 });
  console.log(`TapeReceipt at http://127.0.0.1:${server.address().port}/ (open in two browsers / an incognito window to try both sides)`);
}
