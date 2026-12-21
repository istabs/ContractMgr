// Port of the original's config/tests/test_pwa.py, for a static page: the manifest is a standalone application whose
// start and scope are relative (it is served from any folder, GitHub Pages included), its icons exist with the sizes
// they declare (192 and 512, one maskable), the page links its icons and theme colour, and the service worker answers
// from the network first and from its cache only when the network fails, for the application's files only. That no
// worker is registered on file:// is in shell.test.js.
// @relation(UI-0015, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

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

// sw.js run over a stand-in of the worker's global: a fetch of a file of the application, with the network up or down
function worker(network) {
  const listeners = {}, stored = [];
  const cache = { put: (req, res) => { stored.push(req.url); return Promise.resolve(); }, addAll: () => Promise.resolve() };
  const g = {
    location: { origin: 'https://example.org', href: 'https://example.org/app/sw.js' },
    URL,
    addEventListener: (type, fn) => { listeners[type] = fn; },
    caches: { open: () => Promise.resolve(cache), match: (req) => Promise.resolve({ from: 'cache', url: req.url }), keys: () => Promise.resolve([]) },
    fetch: (req) => (network ? Promise.resolve({ ok: true, from: 'network', url: req.url, clone() { return this; } }) : Promise.reject(new TypeError('offline')))
  };
  g.self = g;
  vm.runInNewContext(read('sw.js'), g);
  return {
    stored,
    get(url, method) {
      let answer = null;
      listeners.fetch({ request: { url, method: method || 'GET' }, respondWith: (p) => { answer = p; } });
      return answer;
    }
  };
}

test('the service worker answers from the network first, and from its cache when the network is down', async () => {
  const up = worker(true);
  assert.equal((await up.get('https://example.org/app/app/js/main.js')).from, 'network');
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(up.stored, ['https://example.org/app/app/js/main.js'], 'what came from the network is kept for later');
  const down = worker(false);
  assert.equal((await down.get('https://example.org/app/index.html')).from, 'cache');
  assert.equal((await down.get('https://example.org/app/')).from, 'cache', 'the start address');
});

test('the service worker leaves alone what is not a file of the application: the data folder, another site, a POST', () => {
  const w = worker(true);
  assert.equal(w.get('https://example.org/app/data/contracts/1.toml'), null);
  assert.equal(w.get('https://other.example/app/index.html'), null);
  assert.equal(w.get('https://example.org/app/index.html', 'POST'), null);
});
