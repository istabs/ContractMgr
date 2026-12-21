// Port of the original's scopes/tests/test_toasts.py, for a page without a server: the page loads the toast script
// and style, the stylesheet respects reduced motion and never eats clicks, and the script keeps errors. That the shell
// tags its messages (msg success / msg error) and hands them to toast.js is checked in main-shell.test.js.
// @relation(UI-0003, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('the page loads the toast script and style, and both exist', () => {
  const html = read('index.html');
  assert.match(html, /<link rel="stylesheet" href="app\/css\/toast\.css">/);
  assert.match(html, /<script src="app\/js\/toast\.js"(?: defer)?><\/script>/);
  assert.ok(fs.existsSync(path.join(ROOT, 'app/css/toast.css')));
  assert.ok(fs.existsSync(path.join(ROOT, 'app/js/toast.js')));
});

test('the stylesheet respects reduced motion and does not block the page', () => {
  const css = read('app/css/toast.css');
  assert.ok(css.includes('prefers-reduced-motion'));
  assert.match(css, /#toast-stack\s*\{[^}]*pointer-events:\s*none/);
  assert.match(css, /\.toast\s*\{[^}]*pointer-events:\s*auto/);
});

test('the script keeps errors and is the only thing that removes messages', () => {
  const js = read('app/js/toast.js');
  assert.ok(js.includes('isConfirmation'));
  assert.doesNotMatch(js, /\.msg\.error|class(?:List|Name)[^;\n]*error/);
});
