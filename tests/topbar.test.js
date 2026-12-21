// Port of the original's tenants/tests/test_topbar.py: the menubar sticks to the top above the content, what sticks
// below it starts under it (--top-h, published by the shell: main-shell.test.js), and the area that holds the Gantt is
// not a scroll container when the side panel is open (UI-0018).
// @relation(UI-0017, scope=file)
// @relation(UI-0018, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
function rule(file, selector) {
  const text = read('app/css/' + file), start = text.indexOf(selector + ' {');
  assert.ok(start >= 0, selector);
  return text.slice(start, text.indexOf('}', start));
}

test('the page has the menubar and the shell measures it', () => {
  assert.ok(read('index.html').includes('<header class="top">'));
  const main = read('app/js/main.js');
  assert.ok(main.includes("'--top-h'"));
  assert.ok(main.includes('ResizeObserver'));
});

test('the menubar sticks to the top above the content with a background', () => {
  const r = rule('app.css', '.top');
  for (const part of ['position: sticky', 'top: 0', 'z-index: 100', 'background: var(--bg)']) assert.ok(r.includes(part), part);
});

test('what sticks below starts under the menubar', () => {
  assert.ok(rule('app.css', '.detail-panel').includes('var(--top-h'));
  assert.ok(rule('gantt-scopes.css', '.gs-toolbar').includes('var(--top-h'));
});

// @relation(UI-0018, scope=function)
test('the area holding the Gantt is not a scroll container when the panel is open; other pages still scroll sideways', () => {
  const css = read('app/css/app.css');
  assert.ok(css.includes('body.has-panel .split-main:has(.gs-toolbar) { overflow-x: clip; }'));
  assert.ok(css.includes('body.has-panel .split-main { overflow-x: auto; }'));
});
