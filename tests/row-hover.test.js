// Port of the original's config/tests/test_row_hover.py: the row under the pointer is tinted with the accent, a
// selected row keeps its colour, the budget table too (app.css, copied unchanged).
// @relation(UI-0007, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const CSS = fs.readFileSync(path.join(__dirname, '../app/css/app.css'), 'utf8');
const PART = 'table.data tbody tr:not(.selected):hover td';
function rule() {
  const m = new RegExp('([^{}]*' + PART.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^{}]*)\\{([^}]*)\\}').exec(CSS);
  assert.ok(m, PART);
  return { selector: m[1], body: m[2] };
}

test('the row under the cursor is tinted with the accent', () => {
  const { body } = rule();
  assert.ok(body.includes('var(--accent)'));
  assert.ok(body.includes('background'));
});

test('the tint follows the theme and has no fixed colour', () => {
  assert.doesNotMatch(rule().body, /#[0-9a-fA-F]{3,6}\b|rgba?\(/);
});

test('a selected row keeps its selection colour', () => {
  assert.ok(rule().selector.includes(':not(.selected)'));
  assert.match(CSS, /tr\.selected td\s*\{[^}]*background/);
});

test('the budget table is covered too', () => {
  assert.ok(rule().selector.includes('.budget-table'));
});
