// The wiring of the side panel (ui/detail-panel.js `wire`) over a small stand-in of the document: the view drawn again
// where it stands keeps its panel on the same item, scrolled as it was, and says `restore` so that the Gantt marks the
// item without scrolling to it; reached anew, or in page mode, or narrow, the panel stays closed (M9, uat-c F1 and F2).
// The copied tests of the original's pure part are in detail-panel.test.js.
// @relation(UI-0005, scope=file)
// @relation(UI-0026, scope=file)
// @relation(GNT-0008, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');

function fakeWindow(mode, width) {
  const events = [], classes = new Set();
  const store = { detailMode: mode };
  globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  globalThis.innerWidth = width;
  globalThis.document = {
    body: { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) } },
    dispatchEvent: (ev) => { events.push(ev.detail); return true; }
  };
  return { events, classes };
}

function fakeView(links) {
  const attrs = {};
  const panel = {
    hidden: true, scrollTop: 0, textContent: '',
    setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: (k) => (k in attrs ? attrs[k] : null),
    removeAttribute: (k) => { delete attrs[k]; }, contains: () => false
  };
  const anchors = (links || []).map((href) => ({ getAttribute: () => href, closest: () => null }));
  const layout = {
    addEventListener: () => {},
    querySelectorAll: (q) => (q === 'a[data-detail]' ? anchors : [])
  };
  return { panel, view: { querySelector: (q) => (q === '#split-layout' ? layout : q === '#detail-panel' ? panel : null), querySelectorAll: () => [] } };
}

const DP = require('../app/js/ui/detail-panel.js');

test('wire: a view without the split layout has no panel', () => {
  fakeWindow('panel', 1400);
  assert.equal(DP.wire({ querySelector: () => null, querySelectorAll: () => [] }, () => {}, { url: '/contracts/1', scroll: 0 }), null);
});

test('wire: drawn again with the panel open, the same item is shown again, scrolled as it was, marked as restored', () => {
  const w = fakeWindow('panel', 1400);
  const { view, panel } = fakeView(['#/contracts/7']);
  const shown = [];
  const p = DP.wire(view, (el, hash) => shown.push(hash), { url: '/contracts/7', scroll: 230 });
  assert.equal(panel.hidden, false);
  assert.equal(panel.getAttribute('data-panel-url'), '/contracts/7');
  assert.equal(panel.scrollTop, 230);
  assert.ok(w.classes.has('has-panel'));
  assert.deepEqual(shown, ['#/contracts/7']);
  assert.deepEqual(w.events, [{ href: '#/contracts/7', restore: true }]);
  assert.deepEqual(p.state(), { url: '/contracts/7', scroll: 230 });
  // an item that is no link of the view (a tender without dates in the Gantt) is shown all the same
  const again = fakeView([]);
  DP.wire(again.view, () => {}, { url: '/tenders/x-1', scroll: 0 });
  assert.equal(again.panel.hidden, false);
});

test('wire: no panel before, page mode, a narrow window or an address that is no path: the panel stays closed', () => {
  for (const [mode, width, previous] of [['panel', 1400, null], ['panel', 1400, { url: null }], ['page', 1400, { url: '/contracts/1' }],
    ['panel', 899, { url: '/contracts/1' }], ['panel', 1400, { url: '//evil.example/x' }], ['panel', 1400, { url: 'contracts/1' }]]) {
    const w = fakeWindow(mode, width);
    const { view, panel } = fakeView(['#/contracts/1']);
    const p = DP.wire(view, () => { throw new Error('nothing is drawn'); }, previous);
    assert.equal(panel.hidden, true, JSON.stringify([mode, width, previous]));
    assert.ok(!w.classes.has('has-panel'));
    assert.equal(p.state(), null);
    assert.ok(w.events.every((e) => e.href === null), 'only a close is announced');
  }
});

test('wire: reopen (back to a view left with the panel open) tells whether it opened and passes restore on', () => {
  const w = fakeWindow('panel', 1400);
  const { view } = fakeView(['#/tenders/3']);
  const p = DP.wire(view, () => {}, null);
  assert.equal(p.reopen('/tenders/3', { restore: true }), true);
  assert.deepEqual(w.events.pop(), { href: '#/tenders/3', restore: true });
  assert.equal(p.reopen('/tenders/3'), true);
  assert.deepEqual(w.events.pop(), { href: '#/tenders/3', restore: false });
  assert.equal(p.reopen(42), false);
  p.close();
  assert.equal(p.state(), null);
  assert.deepEqual(w.events.pop(), { href: null });
});
