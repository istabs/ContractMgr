// The settings of the Gantt kept in localStorage (app/js/gantt-scopes.js, `settingsFrom`): what is read back is data
// of the browser that a page of the same address, an extension or a hand can change, so only the known keys with
// the expected types are taken; anything else leaves the defaults (security review of M9). The file is the page's
// script: it is run here in a context with the window it needs, and nothing of it is drawn.
// @relation(GNT-0006, scope=file)
// @relation(STO-0043, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const window = { GanttCore: {} };
const context = vm.createContext({ window });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../app/js/gantt-scopes.js'), 'utf8'), context);
const settingsFrom = window.CM.draw.ganttSettings;
const OBJECT = vm.runInContext('Object.prototype', context); // the page's own Object (another realm than the test's)
const DEFAULTS = { scopedOnly: false, showAttic: false, showUndated: false, zoom: 1, collapsed: [], from: '', to: '', label: null, search: '' };
const plain = (x) => JSON.parse(JSON.stringify(x));

test('nothing stored, broken JSON or JSON that is not an object: the defaults', () => {
  for (const text of [null, undefined, '', '{', 'undefined', 'null', '[]', '[1,2]', '0', '12', '"x"', 'true', '{"zoom": 2', '\u0000']) {
    const s = settingsFrom(text);
    assert.deepEqual(plain(s), DEFAULTS, String(text));
    assert.equal(Object.getPrototypeOf(s), OBJECT, String(text));
  }
});

test('the known keys with the expected types are taken', () => {
  const stored = { scopedOnly: true, showAttic: true, showUndated: true, zoom: 3.375, collapsed: ['scope:1', 'group:DGA'], from: '2026-01-01', to: '2027-12-31', label: 300 };
  assert.deepEqual(plain(settingsFrom(JSON.stringify(stored))), Object.assign({}, DEFAULTS, stored));
  assert.deepEqual(plain(settingsFrom('{"label": null, "from": "", "zoom": 12}')), Object.assign({}, DEFAULTS, { zoom: 12 }));
  assert.deepEqual(plain(settingsFrom('{"zoom": 1}')), DEFAULTS);
});

test('a key of the wrong type leaves its default; the others are still taken', () => {
  const wrong = {
    scopedOnly: ['true', 1, null, {}], showAttic: ['yes', 0], showUndated: [[]],
    zoom: ['2', null, true, [], 0, 0.5, -1, 13, 1e308, 'Infinity'], collapsed: ['scope:1', { length: 1, 0: 'scope:1' }, null, 7],
    from: [20260101, null, [], {}, true], to: [false, ['2026-01-01']], label: ['300', true, [], {}, -5, 0],
  };
  for (const [key, values] of Object.entries(wrong)) {
    for (const v of values) {
      const s = settingsFrom(JSON.stringify({ [key]: v, showAttic: key === 'showAttic' ? v : true }));
      assert.deepEqual(plain(s)[key], DEFAULTS[key], key + ' = ' + JSON.stringify(v));
      if (key !== 'showAttic') assert.equal(s.showAttic, true, 'the other keys are still taken');
    }
  }
  // an array of folds keeps only its strings
  assert.deepEqual(plain(settingsFrom('{"collapsed": ["scope:1", 2, null, {"a": 1}, ["scope:2"], "group:X"]}').collapsed), ['scope:1', 'group:X']);
  // the search is never taken from the store (the page sets it)
  assert.equal(settingsFrom('{"search": "<img src=x onerror=alert(1)>"}').search, '');
});

test('__proto__, constructor and unknown keys change nothing, neither the result nor Object.prototype', () => {
  for (const text of ['{"__proto__": {"zoom": 5, "polluted": true}}', '{"constructor": {"prototype": {"polluted": true}}}',
    '{"__proto__": null}', '{"polluted": true, "toString": 1, "hasOwnProperty": 2}']) {
    const s = settingsFrom(text);
    assert.deepEqual(plain(s), DEFAULTS, text);
    assert.deepEqual(Object.keys(s).sort(), Object.keys(DEFAULTS).sort(), text);
    assert.equal(Object.getPrototypeOf(s), OBJECT, text);
    assert.equal(s.zoom, 1, text);
    assert.equal(s.polluted, undefined, text);
    assert.equal({}.polluted, undefined, text);
    assert.equal(vm.runInContext('({}).polluted', context), undefined, text);
    assert.equal(typeof s.toString, 'function', text);
  }
});

test('each call gives its own object: a fold added to one is not in the defaults of the next', () => {
  const a = settingsFrom(null);
  a.collapsed.push('scope:1');
  a.zoom = 4;
  assert.deepEqual(plain(settingsFrom(null)), DEFAULTS);
});
