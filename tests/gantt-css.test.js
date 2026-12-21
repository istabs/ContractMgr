// Port of the original's scopes/tests/test_gantt_css.py: the descriptions of the contracts Gantt stay above the bars
// (gantt-scopes.css, copied unchanged).
// @relation(GNT-0009, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const CSS = fs.readFileSync(path.join(__dirname, '../app/css/gantt-scopes.css'), 'utf8');
function rule(selector) {
  const m = new RegExp('^' + selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'm').exec(CSS);
  return m ? m[1] : '';
}
const code = (selector) => rule(selector).replace(/\/\*[\s\S]*?\*\//g, '');
function z(selector) { const m = /z-index:\s*(\d+)/.exec(rule(selector)); return m ? Number(m[1]) : null; }

test('every track is a stacking context below the descriptions', () => {
  assert.notEqual(z('.gs-track'), null, "a bar's z-index must stay inside its track");
  assert.ok(z('.gs-track') < z('.gs-label'));
});

test('the descriptions are sticky and opaque', () => {
  const label = rule('.gs-label');
  assert.ok(label.includes('position: sticky'));
  assert.ok(label.includes('background:'));
});

test('a highlighted description is opaque', () => {
  const label = rule('.gs-tender.gs-hl .gs-label');
  assert.ok(label.includes('background:'));
  assert.ok(!label.includes('--background-modifier-hover'));
  assert.ok(label.includes('var(--background-primary)'));
});

test('bars and arrows do not animate and the descriptions have their own layer', () => {
  assert.doesNotMatch(code('.gs-bar'), /transition\s*:/);
  assert.doesNotMatch(code('.gs-arrow'), /transition\s*:/);
  assert.ok(rule('.gs-label').includes('will-change: transform'));
});

test('the header labels stay above the rest', () => {
  assert.ok(z('.gs-header .gs-label') > z('.gs-label'));
});
