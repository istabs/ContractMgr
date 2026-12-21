// The side panel's buttons (ui/detail-panel.js `wire`) over a stand-in of the document: Page / Side panel is
// remembered by the browser and pressed state follows it; a detail link opens the panel in panel mode and is left to
// the browser in page mode or with a modifier key; the ✕ of the panel closes it, unselects the row and says so.
// @relation(UI-0005, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const DP = require('../app/js/ui/detail-panel.js');

function setup(mode) {
  const store = mode ? { detailMode: mode } : {};
  const events = [], classes = new Set();
  globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  globalThis.innerWidth = 1400;
  globalThis.document = { body: { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } }, dispatchEvent: (ev) => { events.push(ev.detail); return true; } };
  const attrs = {};
  const panel = { hidden: true, textContent: '', setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: (k) => attrs[k] || null, removeAttribute: (k) => { delete attrs[k]; }, contains: () => false };
  const rowClasses = new Set();
  const row = { classList: { add: (c) => rowClasses.add(c), remove: (c) => rowClasses.delete(c) } };
  const link = { getAttribute: () => '#/contracts/7', closest: (q) => (q === 'a[data-detail]' ? link : q === 'tr' ? row : null) };
  const mk = (m) => { const a = { 'data-detail-mode': m }; const b = { attrs: a, listeners: [], getAttribute: (k) => a[k], setAttribute: (k, v) => { a[k] = v; }, addEventListener: (t, fn) => b.listeners.push(fn) }; return b; };
  const buttons = [mk('page'), mk('panel')];
  let onClick = null;
  const layout = { addEventListener: (t, fn) => { onClick = fn; }, querySelectorAll: (q) => (q === 'tr.selected' && rowClasses.has('selected') ? [row] : q === 'a[data-detail]' ? [link] : []) };
  const view = { querySelector: (q) => (q === '#split-layout' ? layout : q === '#detail-panel' ? panel : null), querySelectorAll: (q) => (q === '[data-detail-mode]' ? buttons : []) };
  const shown = [];
  const wired = DP.wire(view, (el, hash) => shown.push(hash), null);
  const click = (target, extra) => { const ev = Object.assign({ target, button: 0, defaultPrevented: false, preventDefault() { ev.defaultPrevented = true; } }, extra); onClick(ev); return ev; };
  return { store, events, classes, panel, row, rowClasses, link, buttons, shown, wired, click };
}

test('Page / Side panel: the choice is remembered by the browser and the pressed button follows it', () => {
  const s = setup(null);
  assert.deepEqual(s.buttons.map((b) => b.attrs['aria-pressed']), ['true', 'false'], 'page by default');
  s.buttons[1].listeners.forEach((fn) => fn());
  assert.equal(s.store.detailMode, 'panel');
  assert.deepEqual(s.buttons.map((b) => b.attrs['aria-pressed']), ['false', 'true']);
  const again = setup('panel');
  assert.deepEqual(again.buttons.map((b) => b.attrs['aria-pressed']), ['false', 'true'], 'the next view starts with the choice');
  assert.equal(setup('nonsense').buttons[0].attrs['aria-pressed'], 'true', 'an unknown value is Page');
});

test('in panel mode a detail link opens the panel and selects its row; in page mode, or with a modifier key, the browser follows it', () => {
  const s = setup('panel');
  const ev = s.click(s.link);
  assert.equal(ev.defaultPrevented, true);
  assert.equal(s.panel.hidden, false);
  assert.deepEqual(s.shown, ['#/contracts/7']);
  assert.ok(s.rowClasses.has('selected'));
  assert.ok(s.classes.has('has-panel'));
  const mod = setup('panel');
  assert.equal(mod.click(mod.link, { metaKey: true }).defaultPrevented, false);
  assert.equal(mod.panel.hidden, true);
  const page = setup('page');
  assert.equal(page.click(page.link).defaultPrevented, false);
  assert.equal(page.panel.hidden, true);
});

test('the ✕ of the panel closes it, unselects the row and says the panel is closed; choosing Page closes it too', () => {
  const s = setup('panel');
  s.click(s.link);
  s.click({ closest: (q) => (q === '[data-panel-close]' ? {} : null) });
  assert.equal(s.panel.hidden, true);
  assert.equal(s.panel.getAttribute('data-panel-url'), null);
  assert.equal(s.rowClasses.has('selected'), false);
  assert.equal(s.classes.has('has-panel'), false);
  assert.deepEqual(s.events[s.events.length - 1], { href: null });
  assert.equal(s.wired.state(), null);
  const t = setup('panel');
  t.click(t.link);
  t.buttons[0].listeners.forEach((fn) => fn());
  assert.equal(t.panel.hidden, true);
  assert.equal(t.store.detailMode, 'page');
});
