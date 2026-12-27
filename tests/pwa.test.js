// Port of the original's config/tests/test_pwa.py, for a static page: the manifest is a standalone application whose
// start and scope are relative (it is served from any folder, GitHub Pages included), its icons exist with the sizes
// they declare (192 and 512, one maskable), the page links its icons and theme colour, and the service worker answers
// for the application's files only. Restated in 1.2.0 (UI-0029): it answers from the cache of its version first and
// asks the network only for a file it does not have. That no worker is registered on file:// is in shell.test.js.
// Updates (UI-0028): the fingerprint written in sw.js and build.js is that of the files, the stamp tool computes and
// writes it, the worker asks the server and not the HTTP cache and answers with its version, and the registration
// looks for a new version and tells the page only when it brings another one. What the shell then shows is in
// main-shell.test.js; a real browser taking a new version is walked by WEB-UI-027.
// @relation(UI-0015, scope=file)
// @relation(UI-0028, scope=file)
// @relation(UI-0029, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const os = require('node:os');
const stamp = require('../tools/stamp.js');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
function pngSize(file) {
  const data = fs.readFileSync(path.join(ROOT, file));
  assert.deepEqual([...data.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], file);
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
}

test('the manifest is a standalone application started from its own folder', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.deepEqual([m.name, m.start_url, m.scope, m.display], ['ContractMgr', './', './', 'standalone']);
});

test('the manifest icons exist with the declared size, 192 and 512, one of them maskable', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  const sizes = new Set(m.icons.map((i) => i.sizes));
  assert.ok(sizes.has('192x192') && sizes.has('512x512'));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  for (const icon of m.icons) {
    const [w, h] = icon.sizes.split('x').map(Number);
    assert.deepEqual(pngSize(icon.src), [w, h], icon.src);
  }
});

test('the page links its icons and theme colour, and the icon files have their sizes', () => {
  const html = read('index.html');
  for (const needle of ['rel="icon"', 'favicon.svg', 'favicon-32.png', 'rel="apple-touch-icon"', 'name="theme-color"', 'app/js/sw-register.js']) assert.ok(html.includes(needle), needle);
  assert.deepEqual(pngSize('assets/icons/apple-touch-icon.png'), [180, 180]);
  assert.deepEqual(pngSize('assets/icons/favicon-32.png'), [32, 32]);
  assert.ok(read('assets/icons/favicon.svg').startsWith('<svg'));
});

// sw.js run over a stand-in of the worker's global: a fetch of a file of the application, with the network up or down;
// `have` lists the addresses the cache of the worker's version holds (as install leaves it: all its files).
function worker(network, keys, have) {
  const listeners = {}, stored = [], added = [], fetched = [], opened = [], deleted = [], calls = [], matched = [];
  const held = new Set(have || []);
  const cache = {
    put: (req, res) => { stored.push(req.url); held.add(req.url); return Promise.resolve(); },
    addAll: (reqs) => { added.push(...reqs); return Promise.resolve(); },
    match: (req, o) => { matched.push(o); const u = new URL(req.url); if (o && o.ignoreSearch) u.search = ''; return Promise.resolve(held.has(u.href) ? { from: 'cache', url: u.href } : undefined); }
  };
  class Request { constructor(url, init) { this.url = new URL(url, 'https://example.org/app/sw.js').href; Object.assign(this, init); } }
  const g = {
    location: { origin: 'https://example.org', href: 'https://example.org/app/sw.js' },
    URL, Request,
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: () => { calls.push('skipWaiting'); return Promise.resolve(); },
    clients: { claim: () => { calls.push('claim'); return Promise.resolve(); } },
    caches: {
      open: (name) => { opened.push(name); return Promise.resolve(cache); },
      match: () => Promise.resolve({ from: 'another version' }), // not to be used: only the cache of its version
      keys: () => Promise.resolve(keys || []),
      delete: (k) => { deleted.push(k); return Promise.resolve(true); }
    },
    // `network`: true (answers OK), false (down) or the fields of the answer ({ ok: false, status: 404 })
    fetch: (req) => { fetched.push(req); return network ? Promise.resolve(Object.assign({ ok: true, from: 'network', url: req.url, clone() { return this; } }, typeof network === 'object' ? network : {})) : Promise.reject(new TypeError('offline')); }
  };
  g.self = g;
  vm.runInNewContext(read('sw.js'), g);
  const life = (type) => { let p = null; listeners[type]({ waitUntil: (x) => { p = x; } }); return p; };
  return {
    stored, added, fetched, opened, deleted, calls, matched,
    install: () => life('install'),
    activate: () => life('activate'),
    message(data, ports) { listeners.message({ data, ports }); },
    get(url, method) {
      let answer = null;
      listeners.fetch({ request: { url, method: method || 'GET' }, respondWith: (p) => { answer = p; } });
      return answer;
    }
  };
}

const ALL = ['', 'index.html', 'app/js/main.js'].map((f) => 'https://example.org/app/' + f);

// @relation(UI-0029, scope=function)
test('the service worker answers from the cache of its version without asking the network, up or down', async () => {
  for (const network of [true, false]) {
    const w = worker(network, [], ALL);
    assert.equal((await w.get('https://example.org/app/app/js/main.js')).from, 'cache', 'network ' + network);
    assert.equal((await w.get('https://example.org/app/')).from, 'cache', 'the start address');
    assert.equal((await w.get('https://example.org/app/index.html?demo')).from, 'cache', 'the demonstration: the query is not part of the file');
    assert.deepEqual(w.fetched, [], 'no request to the server');
    assert.deepEqual([...new Set(w.opened)], ['contractmgr-' + stamp.written().sw], 'only the cache of its own version');
    assert.ok(w.matched.every((o) => o && o.ignoreSearch === true));
  }
});

// @relation(UI-0029, scope=function)
test('a file the cache does not have is asked of the server and kept; with the network down there is no answer', async () => {
  const up = worker(true, [], []);
  const res = await up.get('https://example.org/app/app/js/main.js');
  assert.equal(res.from, 'network');
  assert.deepEqual([up.fetched[0].url, up.fetched[0].cache], ['https://example.org/app/app/js/main.js', 'no-cache']);
  assert.deepEqual(up.stored, ['https://example.org/app/app/js/main.js'], 'kept for the next time');
  assert.equal((await up.get('https://example.org/app/app/js/main.js')).from, 'cache', 'the next time from the cache');
  assert.equal(up.fetched.length, 1);
  const down = worker(false, [], []);
  await assert.rejects(down.get('https://example.org/app/index.html'), /offline/);
  assert.deepEqual(down.stored, []);
  // an answer that is not OK (a 404 of a site half published) is passed on, not kept
  const bad = worker({ ok: false, status: 404 }, [], []);
  assert.equal((await bad.get('https://example.org/app/app/js/main.js')).status, 404);
  assert.deepEqual(bad.stored, []);
});

test('the service worker leaves alone what is not a file of the application: the data folder, another site, a POST', () => {
  const w = worker(true);
  assert.equal(w.get('https://example.org/app/data/contracts/1.toml'), null);
  assert.equal(w.get('https://other.example/app/index.html'), null);
  assert.equal(w.get('https://example.org/app/index.html', 'POST'), null);
});

// ---- updates (UI-0028)

// @relation(UI-0028, scope=function)
test('the fingerprint in sw.js and in build.js is that of the files the worker keeps (npm run stamp when it fails)', () => {
  const now = stamp.fingerprint();
  assert.match(now, /^[0-9a-f]{16}$/);
  assert.deepEqual(stamp.written(), { sw: now, page: now }, 'stale: run `npm run stamp` (or `npm run bump`)');
  assert.equal(require('../app/js/build.js'), now);
  assert.ok(stamp.files().includes(stamp.BUILD_FILE), 'build.js is kept for offline use');
  assert.match(html(), /<script src="app\/js\/build\.js" defer><\/script>[\s\S]*<script src="app\/js\/sw-register\.js" defer><\/script>/, 'the page knows its version before it registers');
});
function html() { return read('index.html'); }

// A small application in a folder of its own: sw.js keeps a page, a script and a picture.
function tinyApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-stamp-'));
  const put = (f, data) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), data); };
  put('sw.js', "var BUILD = '';\nvar FILES = [\n  './',\n  'index.html',\n  'app/js/build.js',\n  'app/js/a.js',\n  'icon.png'\n];\n");
  put('app/js/build.js', "(function () {\n  return '';\n});\n");
  put('index.html', '<!doctype html>\n<p>one</p>\n');
  put('app/js/a.js', 'var a = 1;\n');
  put('icon.png', Buffer.from([0x89, 0x50, 0x0d, 0x0a, 1, 2]));
  return { dir, put, read: (f) => fs.readFileSync(path.join(dir, f), 'utf8') };
}

// @relation(UI-0028, scope=function)
test('stamp: writes one fingerprint into both files, once; any change of a file kept, by content or name, gives another', () => {
  const app = tinyApp();
  const first = stamp.stamp(app.dir);
  assert.equal(first.changed, true);
  assert.deepEqual(stamp.written(app.dir), { sw: first.value, page: first.value });
  assert.match(app.read('sw.js'), new RegExp("^var BUILD = '" + first.value + "';\n"));
  assert.deepEqual(stamp.stamp(app.dir), { value: first.value, changed: false }, 'stamped again: nothing written');
  const seen = new Set([first.value]);
  const changes = [
    () => app.put('index.html', '<!doctype html>\n<p>two</p>\n'),
    () => app.put('app/js/a.js', 'var a = 2;\n'),
    () => app.put('icon.png', Buffer.from([0x89, 0x50, 0x0d, 0x0a, 1, 3])),
    () => app.put('app/js/a.js', ''), // emptied
    () => { app.put('sw.js', app.read('sw.js').replace("'app/js/a.js'", "'app/js/b.js'")); app.put('app/js/b.js', ''); } // renamed, same content
  ];
  for (const change of changes) {
    change();
    const v = stamp.fingerprint(app.dir);
    assert.ok(!seen.has(v), 'a change gave a fingerprint already seen');
    seen.add(v);
  }
});

// @relation(UI-0028, scope=function)
test('stamp: what carries the fingerprint and line ends do not change it; a file that is missing or no place to write fails', () => {
  const app = tinyApp();
  const v = stamp.fingerprint(app.dir);
  app.put('sw.js', app.read('sw.js') + '// a change to the worker itself\n');
  app.put('app/js/build.js', "(function () {\n  return 'abc';\n});\n");
  assert.equal(stamp.fingerprint(app.dir), v, 'sw.js and build.js are not part of it');
  app.put('index.html', '<!doctype html>\r\n<p>one</p>\r\n');
  assert.equal(stamp.fingerprint(app.dir), v, 'a CRLF checkout of a text file');
  app.put('icon.png', Buffer.from([0x89, 0x50, 0x0a, 1, 2]));
  assert.notEqual(stamp.fingerprint(app.dir), v, 'a picture is hashed as its bytes');
  fs.rmSync(path.join(app.dir, 'app/js/a.js'));
  assert.throws(() => stamp.fingerprint(app.dir), /ENOENT/);
  const bare = tinyApp();
  bare.put('app/js/build.js', 'nothing to replace\n');
  const before = bare.read('sw.js');
  assert.throws(() => stamp.stamp(bare.dir), /no fingerprint to replace/);
  assert.equal(bare.read('sw.js'), before, 'nothing written');
  const noList = tinyApp();
  noList.put('sw.js', "var BUILD = '';\n");
  assert.throws(() => stamp.stamp(noList.dir), /no FILES list/);
});

// @relation(UI-0028, scope=function)
test('the worker keeps the files as the server has them now, in a cache named by its fingerprint, and drops its older ones', async () => {
  const build = stamp.written().sw;
  const w = worker(true, ['contractmgr-1.0.1', 'contractmgr-' + build, 'tabs-1a2b', 'other', 'xcontractmgr-1']);
  await w.install();
  assert.deepEqual(w.opened, ['contractmgr-' + build]);
  assert.equal(w.added.length, stamp.files().length);
  assert.ok(w.added.every((r) => r.cache === 'reload'), 'install: not from the HTTP cache');
  assert.equal(w.added[1].url, 'https://example.org/app/index.html');
  await w.activate();
  assert.deepEqual(w.deleted, ['contractmgr-1.0.1'], 'not those of another application of the same origin, such as TABS');
  assert.deepEqual(w.calls, ['skipWaiting', 'claim'], 'the new worker takes over the open pages at once');
  await w.get('https://example.org/app/app/js/main.js?x=1');
  assert.equal(w.fetched.length, 1);
  assert.deepEqual([w.fetched[0].url, w.fetched[0].cache], ['https://example.org/app/app/js/main.js?x=1', 'no-cache'], 'fetch: asked of the server');
});

// @relation(UI-0028, scope=function)
test('the worker says its version to a page that asks with a port, and nothing else to anything else', () => {
  const w = worker(true), got = [];
  const port = { postMessage: (m) => got.push(m) };
  w.message('build', [port]);
  assert.deepEqual(got, [stamp.written().sw]);
  for (const [data, ports] of [['build', undefined], ['build', []], ['other', [port]], [{ build: 1 }, [port]], [null, [port]]]) w.message(data, ports);
  assert.equal(got.length, 1);
});

// sw-register.js over a stand-in of the page: `running` is the page's CM.build; the controller answers with `brings`.
function registration(opts) {
  const o = Object.assign({ running: 'aaaa', controlled: true, protocol: 'https:' }, opts);
  const swListeners = {}, docListeners = {}, events = [], updates = [], intervals = [], registered = [];
  let brings = o.brings, updateFails = false;
  class MessageChannel {
    constructor() {
      const self = this;
      this.port1 = { onmessage: null };
      this.port2 = { postMessage: (m) => { if (self.port1.onmessage) self.port1.onmessage({ data: m }); } };
    }
  }
  const sw = {
    controller: o.controlled ? { postMessage: (m, ports) => { if (m === 'build') ports[0].postMessage(brings); } } : null,
    addEventListener: (t, fn) => { swListeners[t] = fn; },
    register: (url, options) => {
      registered.push([url, JSON.parse(JSON.stringify(options))]);
      return Promise.resolve({ update: () => { updates.push(1); return updateFails ? Promise.reject(new TypeError('offline')) : Promise.resolve(); } });
    }
  };
  const document = {
    visibilityState: 'visible',
    createElement: () => ({}), head: { appendChild() {} },
    addEventListener: (t, fn) => { docListeners[t] = fn; },
    dispatchEvent: (e) => { events.push([e.type, JSON.parse(JSON.stringify(e.detail))]); return true; }
  };
  const g = {
    window: { CM: o.running === null ? undefined : { build: o.running } }, document, navigator: { serviceWorker: sw }, location: { protocol: o.protocol },
    MessageChannel, CustomEvent, setInterval: (fn, ms) => { intervals.push([fn, ms]); }
  };
  vm.runInNewContext(read('app/js/sw-register.js'), g);
  return {
    events, updates, intervals, registered,
    takeOver(build) { brings = build; sw.controller = sw.controller || { postMessage: (m, ports) => { if (m === 'build') ports[0].postMessage(brings); } }; swListeners.controllerchange(); },
    visible(state) { document.visibilityState = state; docListeners.visibilitychange(); },
    offline() { updateFails = true; },
    settle: () => new Promise((r) => setImmediate(r))
  };
}

// @relation(UI-0028, scope=function)
test('registration: the worker is fetched from the server, and a new version is looked for when visible and every hour', async () => {
  const r = registration();
  await r.settle();
  assert.deepEqual(r.registered, [['sw.js', { updateViaCache: 'none' }]]);
  assert.deepEqual(r.intervals.map(([, ms]) => ms), [60 * 60 * 1000]);
  r.visible('hidden');
  assert.equal(r.updates.length, 0, 'hidden: not looked for');
  r.visible('visible');
  r.intervals[0][0]();
  assert.equal(r.updates.length, 2);
  r.offline();
  r.visible('visible');
  await r.settle();
  assert.equal(r.updates.length, 3, 'offline: the failure is swallowed, the next check tries again');
  assert.deepEqual(registration({ protocol: 'file:' }).registered, [], 'not on file://');
});

// @relation(UI-0028, scope=function)
test('registration: the page is told once, and only when the worker that takes it over brings another version', async () => {
  // another version: told, once, with the version brought; then no more looking
  const r = registration({ running: 'aaaa' });
  await r.settle();
  r.takeOver('bbbb');
  assert.deepEqual(r.events, [['cm-update', { build: 'bbbb' }]]);
  r.takeOver('cccc');
  assert.equal(r.events.length, 1, 'told once');
  r.visible('visible');
  assert.equal(r.updates.length, 0, 'once told, it stops asking the server');
  // the version the page runs (it was read from the network before the worker was replaced): nothing
  const same = registration({ running: 'aaaa' });
  same.takeOver('aaaa');
  assert.deepEqual(same.events, []);
  // the first worker of a page that had none: nothing, then a later one with another version is told
  const first = registration({ controlled: false });
  first.takeOver('bbbb');
  assert.deepEqual(first.events, []);
  first.takeOver('cccc');
  assert.deepEqual(first.events, [['cm-update', { build: 'cccc' }]]);
  // an answer that is no version: nothing
  for (const odd of ['', null, 42, { build: 'x' }]) {
    const x = registration();
    x.takeOver(odd);
    assert.deepEqual(x.events, [], String(odd));
  }
  // a page without its version (build.js missing): any version is another one
  const none = registration({ running: null });
  none.takeOver('bbbb');
  assert.equal(none.events.length, 1);
});
