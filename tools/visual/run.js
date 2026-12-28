#!/usr/bin/env node
// The side-by-side comparison of ContractMgr and ContractMgr2 (PLAN.md "Fidelity", documentation/Visual Comparison.md).
//
//   npm run visual -- [page…] [--all] [--theme light|dark] [--original-port N] [--app-port N] [--out DIR]
//
// Starts the original with the fixture in a database of its own (original.py), ContractMgr2's serve.js with the same
// data (?demo&tasks=off: the fixture converted, STO-0018) and Google Chrome headless, driven through its DevTools protocol over
// a WebSocket (Node's own); photographs each page in both apps, light and dark, at the same window size and the same
// "today", and writes the pictures, a difference figure per pair and index.html to tools/visual/out/ (not in git).
// Whatever happens, it stops what it started, by process id, and the original's database is dropped.
// It never writes in the original's folder and never uses port 8000.
// @relation(STO-0036, scope=file)
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const http = require('node:http');
const { spawn, spawnSync } = require('node:child_process');
const P = require('./pages.js');
const PNG = require('./png.js');

const ROOT = path.join(__dirname, '..', '..');
const ORIGINAL = path.resolve(process.env.CONTRACTMGR || path.join(ROOT, '..', 'ContractMgr'), 'code');
const PYTHON = process.env.VISUAL_PYTHON || path.join(ORIGINAL, '.venv', 'bin', 'python');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const NOW = process.env.VISUAL_NOW || '2026-12-10T12:00:00+00:00'; // the oracle's TODAY, at noon in Lisbon
const ADMIN_PERSON = '1'; // the demo's CSA: the fixture's user csa, its administrator

const log = (...a) => console.log('[visual]', ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- what was started, and stopping it ---------------- */

const started = []; // {name, child, stop: async () => void}
let stopping = null;

function waitExit(child, ms) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(false), ms);
    child.once('exit', () => { clearTimeout(t); resolve(true); });
  });
}

async function stopChild(name, child, ms, signal = 'SIGTERM') {
  if (child.exitCode !== null || child.signalCode !== null) return;
  log('stopping', name, 'pid', child.pid);
  try { process.kill(child.pid, signal); } catch (e) { return; }
  if (await waitExit(child, ms)) return;
  log(name, 'did not stop: SIGKILL pid', child.pid);
  try { process.kill(child.pid, 'SIGKILL'); } catch (e) { /* gone */ }
  await waitExit(child, 5000);
}

function stopAll() {
  if (!stopping) {
    stopping = (async () => {
      for (const s of started.splice(0).reverse()) {
        try { await s.stop(); } catch (e) { console.error('[visual] stopping ' + s.name + ': ' + e.message); }
      }
    })();
  }
  return stopping;
}

// what has been photographed, so that an interrupted run still writes its index
const run = { results: [], out: null, meta: '' };

function writeIndex() {
  if (!run.out || !run.results.length) return;
  fs.writeFileSync(path.join(run.out, 'index.html'), P.indexHtml(run.results, run.meta));
  log('written', path.join(run.out, 'index.html'));
}

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => { log('received', sig); stopAll().finally(() => { writeIndex(); process.exit(130); }); });
}

/* ---------------- starting ---------------- */

function portFree(port) {
  return new Promise((resolve) => {
    const s = net.createServer().once('error', () => resolve(false)).once('listening', () => s.close(() => resolve(true)));
    s.listen(port, '127.0.0.1');
  });
}

function answers(port, p) {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, headers: { host: 'localhost:' + port }, timeout: 2000 }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('error', () => resolve(0)).on('timeout', () => { req.destroy(); resolve(0); }).end();
  });
}

async function untilAnswers(port, p, child, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (child.exitCode !== null) throw new Error('the server on port ' + port + ' ended (code ' + child.exitCode + ')');
    if (await answers(port, p) === 200) return;
    await sleep(250);
  }
  throw new Error('nothing answers on port ' + port);
}

function firstLine(stream, ms) {
  return new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error('no answer from the original in ' + ms / 1000 + ' s')), ms);
    const on = (d) => {
      buf += d;
      const i = buf.indexOf('\n');
      if (i >= 0) { clearTimeout(t); stream.off('data', on); resolve(buf.slice(0, i)); }
    };
    stream.setEncoding('utf8');
    stream.on('data', on);
    stream.once('end', () => { clearTimeout(t); reject(new Error('the original ended before it was ready (see original.log)')); });
  });
}

async function startOriginal(port, logFile) {
  if (!fs.existsSync(PYTHON)) throw new Error('No Python of the original at ' + PYTHON + ' (set CONTRACTMGR or VISUAL_PYTHON)');
  const out = fs.openSync(logFile, 'w');
  const child = spawn(PYTHON, ['-I', '-B', path.join(__dirname, 'original.py'), '--port', String(port)],
    { cwd: ROOT, stdio: ['ignore', 'pipe', out], env: Object.assign({}, process.env, { VISUAL_NOW: NOW, PYTHONDONTWRITEBYTECODE: '1' }) });
  started.push({ name: 'the original', child, stop: async () => {
    await stopChild('the original (drops its database)', child, 30000);
    if (child.signalCode === 'SIGKILL') { // its finally did not run: drop the database now
      const r = spawnSync(PYTHON, ['-I', '-B', path.join(__dirname, 'original.py'), '--drop'], { cwd: ROOT, encoding: 'utf8' });
      log('dropping the database again:', (r.stderr || '').trim() || 'nothing left');
    }
    fs.closeSync(out);
  } });
  log('the original: pid', child.pid, 'port', port);
  const info = JSON.parse(await firstLine(child.stdout, 120000));
  child.stdout.resume();
  await untilAnswers(port, '/accounts/login/', child);
  return info;
}

async function startApp(port, logFile) {
  const out = fs.openSync(logFile, 'w');
  const child = spawn(process.execPath, [path.join(ROOT, 'serve.js'), String(port)],
    { cwd: ROOT, stdio: ['ignore', out, out], env: Object.assign({}, process.env, { NO_OPEN: '1' }) });
  started.push({ name: 'serve.js', child, stop: async () => { await stopChild('serve.js', child, 5000); fs.closeSync(out); } });
  log('ContractMgr2 (serve.js): pid', child.pid, 'port', port);
  await untilAnswers(port, '/', child);
}

async function startChrome(width, height) {
  if (!fs.existsSync(CHROME)) throw new Error('No Chrome at ' + CHROME + ' (set CHROME)');
  const profile = fs.mkdtempSync(path.join(process.env.VISUAL_TMP || os.tmpdir(), 'cm2-visual-chrome-'));
  const child = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1',
    '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync',
    '--disable-background-networking', '--disable-component-update', '--password-store=basic', '--use-mock-keychain',
    '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=' + width + ',' + height, 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] });
  let cdp = null;
  started.push({ name: 'Chrome', child, stop: async () => {
    if (cdp) { try { await Promise.race([cdp.send('Browser.close'), sleep(3000)]); } catch (e) { /* closed */ } cdp.close(); }
    await stopChild('Chrome', child, 10000);
    fs.rmSync(profile, { recursive: true, force: true });
  } });
  log('Chrome: pid', child.pid);
  const ws = await new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error('Chrome gave no DevTools address')), 30000);
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (d) => {
      buf += d;
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
      if (m) { clearTimeout(t); resolve(m[1]); }
    });
    child.once('exit', () => { clearTimeout(t); reject(new Error('Chrome ended: ' + buf.slice(-500))); });
  });
  child.stderr.resume();
  if (!/^ws:\/\/127\.0\.0\.1:\d+\//.test(ws)) throw new Error('unexpected DevTools address ' + ws);
  cdp = await CDP.connect(ws);
  return cdp;
}

/* ---------------- the DevTools protocol, the little of it needed ---------------- */

class CDP {
  static connect(url) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.onopen = () => resolve(new CDP(ws));
      ws.onerror = () => reject(new Error('cannot connect to ' + url));
    });
  }
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.waiters = [];
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
      } else if (msg.method) {
        this.waiters = this.waiters.filter((w) => !(w.method === msg.method && w.session === msg.sessionId && (w.resolve(msg.params), true)));
      }
    };
    ws.onclose = () => { for (const { reject } of this.pending.values()) reject(new Error('DevTools closed')); this.pending.clear(); };
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(Object.assign({ id, method, params }, sessionId ? { sessionId } : {})));
    });
  }
  once(method, session, ms = 30000) {
    return new Promise((resolve, reject) => {
      const w = { method, session, resolve: (p) => { clearTimeout(t); resolve(p); } };
      const t = setTimeout(() => { this.waiters = this.waiters.filter((x) => x !== w); reject(new Error('timed out waiting for ' + method)); }, ms);
      this.waiters.push(w);
    });
  }
  close() { try { this.ws.close(); } catch (e) { /* closed */ } }
}

/* ---------------- one tab ---------------- */

// Run before every document of the tab: the theme (localStorage "theme", the original's theme.js and ours), "Who am
// I?" for the demo (ContractMgr2), and the same "today" as the original's (Date moves on from NOW).
function initScript(theme) {
  return `(() => {
  try { localStorage.setItem('theme', ${JSON.stringify(theme)}); localStorage.setItem('contractmgr2.whoami.demo', ${JSON.stringify(ADMIN_PERSON)}); } catch (e) {}
  const Real = Date, fixed = Real.parse(${JSON.stringify(NOW)}), start = Real.now();
  const now = () => fixed + (Real.now() - start);
  class FixedDate extends Real {
    constructor(...a) { if (a.length) super(...a); else super(now()); }
    static now() { return now(); }
  }
  globalThis.Date = FixedDate;
})();`;
}

async function openTab(cdp, width, height) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => cdp.send(m, p, sessionId);
  await s('Page.enable'); await s('Runtime.enable'); await s('Network.enable');
  await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  let script = null;
  const tab = {
    s,
    async theme(theme) {
      if (script) await s('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
      script = (await s('Page.addScriptToEvaluateOnNewDocument', { source: initScript(theme) })).identifier;
      await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
    },
    async eval(expression) {
      const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text);
      return r.result.value;
    },
    async go(url) {
      const loaded = cdp.once('Page.loadEventFired', sessionId);
      const r = await s('Page.navigate', { url });
      if (r.errorText) throw new Error(url + ': ' + r.errorText);
      await loaded;
      await tab.settle();
    },
    // until the document is complete and its markup has not changed for a while, and the fonts are loaded
    async settle(ms = 10000) {
      const end = Date.now() + ms;
      let last = '', same = 0;
      while (Date.now() < end && same < 3) {
        await sleep(150);
        let now = '';
        try { now = await tab.eval('document.readyState + "|" + document.documentElement.outerHTML.length'); } catch (e) { now = ''; }
        same = now && now === last && now.startsWith('complete') ? same + 1 : 0;
        last = now;
      }
      try { await tab.eval('document.fonts ? document.fonts.ready.then(() => true) : true'); } catch (e) { /* navigating */ }
      await sleep(200);
    },
    // empty the Name field of the page's form and press its Save button, the browser's own checks off (both apps)
    async emptyName() {
      const navigated = cdp.once('Page.loadEventFired', sessionId, 5000).catch(() => null);
      const ok = await tab.eval(`(() => {
        const i = document.querySelector('form input[name="name"]');
        if (!i) return 'no Name field';
        i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true }));
        i.form.noValidate = true;
        const b = Array.from(i.form.elements).find((e) => e.type === 'submit' && /save/i.test(e.textContent || e.value));
        if (!b) return 'no Save button';
        b.click(); return 'ok';
      })()`);
      if (ok !== 'ok') throw new Error(ok);
      await navigated; // the original posts and draws the page again; ContractMgr2 draws it in place
      await tab.settle();
    },
    // press Edit plan above a tender's chart (both apps share plan-edit.js); with `review`, focus the handle of the
    // first bar that can change, move it 7 days with the arrow keys and press Enter, until the review window is open
    async editPlan(review) {
      const ok = await tab.eval(`(() => {
        const t = document.querySelector('[data-plan-toggle]');
        if (!t) return 'no Edit plan';
        t.click();
        if (!${review ? 'true' : 'false'}) return 'ok';
        const h = document.querySelector('.gw-phase[data-editable] .gw-handle');
        if (!h) return 'no handle';
        h.focus();
        const key = (k) => h.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
        for (let i = 0; i < 7; i++) key('ArrowRight');
        key('Enter');
        return 'ok';
      })()`);
      if (ok !== 'ok') throw new Error(ok);
      if (review) {
        const end = Date.now() + 5000;
        while (Date.now() < end && !(await tab.eval('!!document.querySelector("#plan-review dialog[open], #plan-review .msg")'))) await sleep(100);
      }
      await tab.settle();
    },
    async shoot(file) {
      const m = await s('Page.getLayoutMetrics');
      const size = m.cssContentSize || m.contentSize;
      const w = width, h = Math.max(height, Math.ceil(size.height));
      const { data } = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: Math.min(h, 16000), scale: 1 } });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
    }
  };
  return tab;
}

/* ---------------- the run ---------------- */

async function main() {
  const opts = P.parseArgs(process.argv.slice(2), process.env);
  const pages = P.select(opts);
  const out = path.resolve(opts.out || path.join(__dirname, 'out'));
  if (out === ORIGINAL || out.startsWith(path.dirname(ORIGINAL) + path.sep)) throw new Error('--out may not be in the original\'s folder');
  fs.mkdirSync(out, { recursive: true });
  for (const port of [opts.originalPort, opts.appPort]) if (!(await portFree(port))) throw new Error('port ' + port + ' is in use: choose another with --original-port / --app-port');

  const results = run.results;
  run.out = out;
  run.meta = 'Run ' + new Date().toISOString() + ' · today fixed at ' + NOW + ' · window ' + opts.width + '×' + opts.height +
    ' · the original with tools/oracle/fixture.json signed in as csa (administrator); ContractMgr2 with ?demo&tasks=off (example/) as CSA';
  try {
    const info = await startOriginal(opts.originalPort, path.join(out, 'original.log'));
    log('the original is ready; database', info.database);
    await startApp(opts.appPort, path.join(out, 'app.log'));
    const cdp = await startChrome(opts.width, opts.height);
    const tab = await openTab(cdp, opts.width, opts.height);
    await tab.s('Network.setCookie', { name: info.cookie, value: info.session, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' });
    for (const theme of opts.themes) {
      await tab.theme(theme);
      for (const page of pages) {
        const r = { page, theme, diff: null, error: null };
        const shots = {};
        for (const [app, url] of [['original', P.originalUrl(opts.originalPort, page)], ['cm2', P.appUrl(opts.appPort, page)]]) {
          const file = path.join(out, P.shotName(page, app, theme));
          try {
            await tab.go('about:blank');
            await tab.go(url);
            if (page.action === 'empty-name') await tab.emptyName();
            if (page.action === 'edit-plan' || page.action === 'plan-review') await tab.editPlan(page.action === 'plan-review');
            await tab.shoot(file);
            shots[app] = file;
            // the demonstration's banner (a deliberate difference) moves the whole page down: the difference figure
            // compares a second picture without it, so that what lies under it lines up
            if (app === 'cm2' && await tab.eval('(() => { const b = document.getElementById("banner"); if (!b || !b.querySelector(".banner.demo")) return false; b.style.display = "none"; return true; })()')) {
              const aligned = path.join(out, P.shotName(page, 'cm2-aligned', theme));
              await sleep(200);
              await tab.shoot(aligned);
              shots.aligned = aligned;
            }
          } catch (e) {
            r.error = (r.error ? r.error + '; ' : '') + app + ': ' + e.message;
            fs.rmSync(file, { force: true });
          }
        }
        if (shots.original && shots.cm2) {
          try {
            const d = PNG.diff(PNG.decode(fs.readFileSync(shots.original)), PNG.decode(fs.readFileSync(shots.aligned || shots.cm2)));
            const name = page.name + '.diff.' + theme + '.png';
            fs.writeFileSync(path.join(out, name), PNG.encode(d.image));
            r.diff = { file: name, share: d.share, sameSize: d.sameSize, aligned: !!shots.aligned };
          } catch (e) { r.error = (r.error ? r.error + '; ' : '') + 'difference: ' + e.message; }
        }
        log(page.name, theme, r.error ? 'ERROR ' + r.error : r.diff ? (r.diff.share * 100).toFixed(2) + ' % differ' : '');
        results.push(r);
      }
    }
  } finally {
    await stopAll();
    writeIndex();
  }
  return results.some((r) => r.error) ? 1 : 0;
}

if (require.main === module) {
  main().then((code) => process.exit(code), (e) => { console.error('[visual] ' + e.message); stopAll().finally(() => process.exit(1)); });
}
