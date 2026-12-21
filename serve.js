#!/usr/bin/env node
// @relation(STO-0009, scope=file)
// @relation(SEC-0005, scope=file)
/* Local static server without dependencies: `node serve.js [port]` (default 8437, or PORT).
 * The default is a port other local tools do not use: the folders a browser remembers belong to the address, so a page of
 * another tool served there could reach them (SEC-0005). Serves the application from
 * http://localhost:<port> and opens the browser. NO_OPEN=1 does not open it. */
'use strict';
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), { exec } = require('node:child_process');

const ROOT = __dirname;
const PUBLIC = new Set(['index.html', 'manifest.webmanifest', 'sw.js', 'app', 'vendor', 'assets', 'example']);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.toml': 'text/plain; charset=utf-8'
};
const HEADERS = {
  'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'"
};

// An error answer is its status as plain text (UTF-8), so that no browser guesses its type (M9, ZAP baseline).
// @relation(STO-0009, scope=function)
function answer(res, status, extra, body) {
  const plain = body === undefined ? { 'Content-Type': 'text/plain; charset=utf-8' } : {};
  res.writeHead(status, Object.assign({}, HEADERS, plain, extra));
  res.end(body === undefined ? String(status) : body);
}

function handle(req, res) {
  // Only the local host, so that a site that points its own name at 127.0.0.1 cannot read anything (DNS rebinding)
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host || '')) return answer(res, 421);
  if (req.method !== 'GET' && req.method !== 'HEAD') return answer(res, 405, { Allow: 'GET, HEAD' });
  let p;
  try { p = decodeURIComponent(req.url.split('?')[0]); } catch (e) { return answer(res, 400); }
  if (p.includes('\0')) return answer(res, 400);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT + path.sep)) return answer(res, 403);
  // only the application itself: not tests/, tools/, .git, documentation or package.json
  const parts = path.relative(ROOT, file).split(path.sep);
  if (!PUBLIC.has(parts[0]) || parts.some((s) => s.startsWith('.'))) return answer(res, 403);
  fs.readFile(file, (err, data) => {
    if (err) return answer(res, 404);
    answer(res, 200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }, req.method === 'HEAD' ? '' : data);
  });
}

const createServer = () => http.createServer(handle);
const DEFAULT_PORT = 8437;
const portOf = (argv, env) => Number(argv[0] || env.PORT || DEFAULT_PORT);
// Only on the loopback address: nobody else on the network can reach the page or the files it serves.
// @relation(STO-0009, scope=function)
const HOST = '127.0.0.1';
const listen = (port, ready) => createServer().listen(port, HOST, ready);
module.exports = { createServer, listen, HOST, DEFAULT_PORT, portOf };

if (require.main === module) {
  const port = portOf(process.argv.slice(2), process.env);
  const server = listen(port, () => {
    const url = 'http://localhost:' + port + '/';
    console.log('ContractMgr at ' + url + '  (Ctrl+C to stop)');
    if (!process.env.NO_OPEN) exec((process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start ""' : 'xdg-open') + ' ' + url);
  });
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? 'Port ' + port + ' is in use: try `node serve.js <another port>`' : e.message);
    process.exit(1);
  });
}
