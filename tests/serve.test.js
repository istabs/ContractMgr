// @relation(STO-0009, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createServer } = require('../serve.js');

let server, port;
test.before(async () => { server = createServer(); await new Promise((r) => server.listen(0, '127.0.0.1', r)); port = server.address().port; });
test.after(() => server.close());

const get = (path, { method = 'GET', host } = {}) => new Promise((resolve, reject) => {
  http.request({ port, host: '127.0.0.1', path, method, headers: host === undefined ? {} : { host } }, (res) => {
    let body = '';
    res.on('data', (c) => { body += c; });
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
  }).on('error', reject).end();
});

test('serves the application with the protective headers', async () => {
  for (const p of ['/', '/index.html', '/app/js/storage.js', '/sw.js', '/manifest.webmanifest', '/?demo']) {
    const r = await get(p);
    assert.equal(r.status, 200, p);
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.equal(r.headers['x-frame-options'], 'DENY');
  }
  assert.match((await get('/')).headers['content-type'], /text\/html/);
  assert.equal((await get('/', { method: 'HEAD' })).body, '');
});

test('serves nothing but the application', async () => {
  for (const p of ['/package.json', '/serve.js', '/tests/serve.test.js', '/.git/config', '/PLAN.md', '/app/../package.json',
    '/%2e%2e/%2e%2e/etc/passwd', '/app/%2e%2e%2fPLAN.md', '/requirements/ui.sdoc']) {
    assert.equal((await get(p)).status, 403, p);
  }
  assert.equal((await get('/app/js/absent.js')).status, 404);
});

test('refuses other methods, other hosts and broken addresses', async () => {
  for (const method of ['POST', 'PUT', 'DELETE']) assert.equal((await get('/', { method })).status, 405);
  assert.equal((await get('/', { host: 'evil.example' })).status, 421);
  assert.equal((await get('/', { host: 'localhost.evil.example' })).status, 421);
  assert.equal((await get('/%ZZ')).status, 400);
  assert.equal((await get('/%00')).status, 400);
});

// Security review of M5: the folders remembered by the browser belong to the address, so the default port is one that
// other local tools do not use (8000 is Python's and Django's), and a page of another tool never shares it.
// @relation(SEC-0005, scope=function)
test('the default port is 8437, not the 8000 other local servers use', () => {
  const { DEFAULT_PORT, portOf } = require('../serve.js');
  assert.equal(DEFAULT_PORT, 8437);
  assert.equal(portOf([], {}), 8437);
  assert.equal(portOf(['9000'], { PORT: '9100' }), 9000);
  assert.equal(portOf([], { PORT: '9100' }), 9100);
});

// M9 (OWASP ZAP baseline): an error answer says what it is, plain text in UTF-8, with the protective headers, so that
// no browser guesses its type; HEAD gives no body
// @relation(STO-0009, scope=function)
test('every error answer is plain text with the protective headers', async () => {
  const cases = [['/package.json', {}, 403], ['/app/js/absent.js', {}, 404], ['/', { method: 'POST' }, 405], ['/%ZZ', {}, 400],
    ['/', { host: 'evil.example' }, 421], ['/', { method: 'DELETE', host: 'evil.example' }, 421], ['/absent', { method: 'HEAD' }, 403],
    ['/app/absent.css', { method: 'HEAD' }, 404]];
  for (const [p, opts, status] of cases) {
    const r = await get(p, opts);
    assert.equal(r.status, status, p);
    assert.equal(r.headers['content-type'], 'text/plain; charset=utf-8', p + ' ' + status);
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.equal(r.headers['cache-control'], 'no-cache');
    assert.equal(r.body, opts.method === 'HEAD' ? '' : String(status));
  }
  assert.equal((await get('/', { method: 'PUT' })).headers.allow, 'GET, HEAD');
});

// M9 audit (F10): the clauses of STO-0009 that no test held — the loopback address, HEAD, the two other protective
// headers, and a hidden name inside a folder that is served
// @relation(STO-0009, scope=function)
test('npm start listens on the loopback address only', async () => {
  const { listen, HOST } = require('../serve.js');
  assert.equal(HOST, '127.0.0.1');
  const s = await new Promise((resolve) => { const x = listen(0, () => resolve(x)); });
  try { assert.equal(s.address().address, '127.0.0.1'); } finally { s.close(); }
});

// @relation(STO-0009, scope=function)
test('HEAD is answered as GET, without the body; every answer forbids framing and the referrer', async () => {
  for (const p of ['/', '/app/js/storage.js', '/manifest.webmanifest']) {
    const g = await get(p), h = await get(p, { method: 'HEAD' });
    assert.equal(h.status, 200, p);
    assert.equal(h.body, '');
    assert.equal(h.headers['content-type'], g.headers['content-type']);
    assert.ok(g.body.length > 0);
  }
  for (const [p, opts] of [['/', {}], ['/package.json', {}], ['/', { method: 'POST' }], ['/', { host: 'evil.example' }], ['/app/absent.js', {}]]) {
    const r = await get(p, opts);
    assert.equal(r.headers['referrer-policy'], 'no-referrer', p);
    assert.equal(r.headers['content-security-policy'], "frame-ancestors 'none'", p);
    assert.equal(r.headers['x-frame-options'], 'DENY', p);
  }
});

// @relation(STO-0009, scope=function)
test('a hidden name inside a served folder is refused, whether or not it exists', async () => {
  for (const p of ['/app/.hidden.js', '/app/js/.eslintrc', '/vendor/.git/config', '/example/.DS_Store', '/app/%2Ehidden', '/.well-known/x']) {
    assert.equal((await get(p)).status, 403, p);
  }
});
