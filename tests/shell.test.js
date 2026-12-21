// @relation(SEC-0001, scope=file)
// @relation(SEC-0003, scope=file)
// @relation(STO-0002, scope=file)
// @relation(STO-0010, scope=file)
// @relation(UI-0015, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const html = read('index.html');
const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
const refs = [...html.matchAll(/<(?:script|link|img)\b[^>]*?(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
const cached = [...read('sw.js').split('var FILES = [')[1].split('];')[0].matchAll(/'([^']+)'/g)].map((m) => m[1]);

test('the version is SemVer and equals package.json', () => {
  const version = require('../app/js/version.js');
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(version, require('../package.json').version);
});

test('bump raises one part and refuses anything else', () => {
  const { next } = require('../tools/bump.js');
  assert.equal(next('1.2.3', 'patch'), '1.2.4');
  assert.equal(next('1.2.3', 'minor'), '1.3.0');
  assert.equal(next('1.2.3', 'major'), '2.0.0');
  assert.equal(next('1.2.3', '4.0.0'), '4.0.0');
  for (const arg of [undefined, '', 'big', '1.2']) assert.equal(next('1.2.3', arg), null);
});

test('the policy allows no inline script and no eval', () => {
  assert.match(csp, /default-src 'none'/);
  assert.doesNotMatch(/script-src ([^;]+)/.exec(csp)[1], /unsafe|http|\*|data:|blob:/);
  assert.ok(scripts.length > 0);
  for (const [, attrs, body] of scripts) { assert.match(attrs, /\bsrc=/); assert.equal(body.trim(), ''); }
  assert.doesNotMatch(html, /<[^>]+\son\w+=/);
});

// M9 (OWASP ZAP baseline): styles come from the application's files only; the page writes style attributes (bar
// widths, positions) but never a <style> element, so only attributes may be inline (style-src-attr)
// @relation(SEC-0001, scope=function)
test('the policy allows no inline style element, only style attributes', () => {
  const dir = (name) => { const m = new RegExp('(?:^|;\\s*)' + name + ' ([^;]+)').exec(csp); return m ? m[1].trim() : null; };
  assert.equal(dir('style-src'), "'self' file:");
  assert.equal(dir('style-src-attr'), "'unsafe-inline'");
  assert.equal(dir('style-src-elem'), null, 'elements fall back to style-src');
  assert.doesNotMatch(html, /<style[\s>]/i);
});

// M9 audit (F10): each directive of the page's policy, so that opening one (a form sent elsewhere, pictures of data:
// or another site, plugins, scripts by double click lost) fails a test
// @relation(SEC-0001, scope=function)
test('the policy: every directive as it must be, nothing else', () => {
  const dirs = Object.fromEntries(csp.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const [name, ...values] = d.split(/\s+/);
    return [name, values.join(' ')];
  }));
  assert.deepEqual(dirs, {
    'default-src': "'none'", 'script-src': "'self' file:", 'style-src': "'self' file:", 'style-src-attr': "'unsafe-inline'",
    'img-src': "'self' blob: file:", 'connect-src': "'self'", 'manifest-src': "'self' file:", 'worker-src': "'self'",
    'object-src': "'none'", 'base-uri': "'none'", 'form-action': "'none'",
  });
  assert.doesNotMatch(dirs['img-src'], /data:|https?:|\*/);
  assert.doesNotMatch(dirs['script-src'] + dirs['style-src'], /unsafe/);
  assert.equal((html.match(/http-equiv="Content-Security-Policy"/g) || []).length, 1);
});

// @relation(STO-0002, scope=function)
test('vendored libraries are pinned: each says its version in its first line', () => {
  for (const lib of fs.readdirSync(path.join(ROOT, 'vendor'))) {
    const files = fs.readdirSync(path.join(ROOT, 'vendor', lib)).filter((f) => f.endsWith('.js'));
    assert.ok(files.length > 0, lib);
    for (const f of files) {
      const first = read('vendor/' + lib + '/' + f).split('\n')[0];
      assert.match(first, new RegExp('^/\\*! ' + lib + ' \\d+\\.\\d+\\.\\d+ \\| '), lib + '/' + f);
    }
  }
  assert.match(read('vendor/smol-toml/smol-toml.js').split('\n')[0], /smol-toml 1\.9\.1 \| BSD-3-Clause/);
});

test('only classic scripts, all local and present', () => {
  assert.doesNotMatch(html, /type="module"/);
  for (const ref of refs) {
    assert.doesNotMatch(ref, /^(https?:)?\/\/|^\//, ref);
    assert.ok(fs.existsSync(path.join(ROOT, ref)), ref);
  }
});

// @relation(UI-0029, scope=function)
test('the scripts of the body are deferred, so fetched at once and run in order; the theme runs first, not deferred', () => {
  const [head, body] = html.split('<body>');
  const tags = (part) => [...part.matchAll(/<script\b([^>]*)><\/script>/g)].map((m) => m[1]);
  assert.deepEqual(tags(head), [' src="app/js/theme.js"'], 'the theme, before the page is drawn');
  const inBody = tags(body);
  assert.equal(inBody.length, scripts.length - 1);
  for (const attrs of inBody) assert.match(attrs, /^ src="[^"]+" defer$/, attrs);
  assert.doesNotMatch(html, /\basync\b/, 'async would not keep the order');
});

test('the service worker keeps every file of the page and only files that exist', () => {
  for (const ref of refs.filter((r) => r !== './')) assert.ok(cached.includes(ref), ref + ' is not in sw.js');
  for (const file of cached) assert.ok(fs.existsSync(path.join(ROOT, file)), file);
});

test('the manifest names icons that exist, one of them maskable', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) assert.ok(cached.includes(icon.src), icon.src);
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'));
});

test('vendored libraries come with their licence', () => {
  for (const lib of fs.readdirSync(path.join(ROOT, 'vendor'))) assert.ok(fs.existsSync(path.join(ROOT, 'vendor', lib, 'LICENSE')), lib);
});

test('every module of the pages, the services and the domain is loaded by the page, and in an order that works', () => {
  const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(dir + '/' + e.name) : [dir + '/' + e.name]);
  const loaded = scripts.map(([, attrs]) => /src="([^"]+)"/.exec(attrs)[1]);
  for (const file of ['app/js/ui', 'app/js/services', 'app/js/domain'].flatMap(walk).filter((f) => f.endsWith('.js')))
    assert.ok(loaded.includes(file), file + ' is not loaded by index.html');
  const at = (f) => loaded.indexOf(f);
  // what a module needs comes before it (the wrappers read root.CM.<name> when they run)
  assert.ok(at('app/js/ui/html.js') < at('app/js/ui/table.js'));
  assert.ok(at('app/js/services/common.js') < at('app/js/services/settings.js'));
  assert.ok(at('app/js/services/settings.js') < at('app/js/ui/pages/settings.js'));
  assert.ok(at('app/js/model.js') < at('app/js/domain/list-orders.js'));
  assert.ok(loaded.indexOf('app/js/main.js') > Math.max(...loaded.filter((f) => f.startsWith('app/js/ui/')).map(at)), 'the shell comes after every page');
  assert.ok(!loaded.some((f) => /proof/.test(f)), 'the M0 proof page is gone');
});

// @relation(TND-0012, scope=function)
// @relation(UI-0020, scope=function)
test('the page has the menubar of the original and the places the shell fills', () => {
  const nav = /<nav class="main-nav" id="main-nav" hidden>([\s\S]*?)<\/nav>/.exec(html)[1];
  assert.deepEqual([...nav.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]),
    [['#/', 'Dashboard'], ['#/contracts', 'Contracts'], ['#/tenders', 'Tenders'], ['#/todos', 'Todos'], ['#/settings', 'Settings']]);
  for (const id of ['tenant', 'who', 'problems-link', 'banner', 'messages', 'view', 'nav-todos']) assert.match(html, new RegExp('id="' + id + '"'), id);
  assert.match(html, /data-theme-select/);
});

// Chrome reads a manifest named on a file:// page and prints two errors in the console (it may not fetch it there):
// the page names it only when it is served over http or https, where it can be installed.
// @relation(UI-0015, scope=function)
test('the manifest is named only on http and https, not on file://', () => {
  const vm = require('node:vm');
  assert.doesNotMatch(html, /rel="manifest"/);
  assert.ok(cached.includes('manifest.webmanifest'));
  const run = (protocol, sw) => {
    const added = [], registered = [];
    const document = {
      createElement: (tag) => ({ tag }),
      head: { appendChild: (el) => added.push(el) }
    };
    const navigator = sw ? { serviceWorker: { addEventListener() {}, register: (u) => { registered.push(u); return Promise.resolve({ update: () => Promise.resolve() }); } } } : {};
    document.addEventListener = () => {};
    vm.runInNewContext(read('app/js/sw-register.js'), { window: {}, document, navigator, location: { protocol }, setInterval() {} });
    return { links: added.map((el) => el.tag + ' ' + el.rel + ' ' + el.href), registered };
  };
  assert.deepEqual(run('file:', true), { links: [], registered: [] });
  assert.deepEqual(run('http:', true), { links: ['link manifest manifest.webmanifest'], registered: ['sw.js'] });
  assert.deepEqual(run('https:', false), { links: ['link manifest manifest.webmanifest'], registered: [] }, 'installable without a worker too');
});

// A browser that can't write a folder reads the files once, when they are chosen (M9 audit, F10.5): the banner says so.
// @relation(STO-0004, scope=function)
test('the read-only banner says the folder is shown as it was when chosen, and that a reload asks for it again', () => {
  const main = read('app/js/main.js').replace(/\s+/g, ' ');
  assert.match(main, /The pages show the folder as it was when it was chosen: a change made to it since shows once it is chosen again, and reloading the page asks for it again\./);
});
