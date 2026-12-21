// Port of the original's config/tests/test_sort_arrows.py: each sort arrow of a header is a big click target with a
// background under the pointer (app.css, copied unchanged).
// @relation(UI-0008, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const CSS = fs.readFileSync(path.join(__dirname, '../app/css/app.css'), 'utf8');
function body(selector) {
  const m = new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}').exec(CSS);
  assert.ok(m, selector);
  return m[1];
}

test('each arrow is a big click target', () => {
  const b = body('table.data th .sort-dirs a');
  assert.ok(Number(/min-width:\s*([\d.]+)rem/.exec(b)[1]) >= 1.5);
  assert.ok(Number(/height:\s*([\d.]+)rem/.exec(b)[1]) >= 0.9);
  assert.ok(Number(/font-size:\s*([\d.]+)rem/.exec(b)[1]) >= 1.0);
});

test('the arrow under the pointer gets a background', () => {
  assert.ok(body('table.data th .sort-dirs a:hover').includes('background'));
});
