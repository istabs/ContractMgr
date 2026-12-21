// Port of the original's config/tests/test_theme.py (theme.test.js is the copied test of theme.js itself): every
// dark block of the stylesheets yields to a chosen light theme, and the page applies the kept theme before it paints
// (theme.js in the head, not deferred, with the selector of three choices).
// @relation(UI-0013, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CSS_DIR = path.join(ROOT, 'app/css');
const THEMED = ['app.css', 'budget.css', 'toast.css', 'priority-map.css'];
const css = (name) => fs.readFileSync(path.join(CSS_DIR, name), 'utf8');

test('every system dark block yields to a chosen light theme', () => {
  for (const name of THEMED) {
    for (const m of css(name).matchAll(/@media \(prefers-color-scheme: dark\)\s*\{([\s\S]*?)\n?\}\s*(?=\n|$)/g))
      assert.ok(m[1].includes(':root:not([data-theme="light"])'), name + ': dark block ignores a chosen light theme');
  }
});

test('every file with a system dark block also has a chosen dark one', () => {
  for (const name of THEMED) if (css(name).includes('prefers-color-scheme: dark')) assert.ok(css(name).includes(':root[data-theme="dark"]'), name);
});

test('no stylesheet has an unguarded system dark block', () => {
  for (const name of fs.readdirSync(CSS_DIR).filter((f) => f.endsWith('.css'))) {
    if (css(name).includes('prefers-color-scheme: dark')) assert.ok(css(name).includes('data-theme="light"'), name + ' would stay dark when light is chosen');
  }
});

test('the chosen theme sets the browser colour scheme', () => {
  assert.match(css('app.css'), /:root\[data-theme="light"\]\s*\{\s*color-scheme: light/);
  assert.match(css('app.css'), /:root\[data-theme="dark"\]\s*\{\s*color-scheme: dark/);
});

test('the page has the selector with three options and loads theme.js in the head, not deferred: applied before paint', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('data-theme-select'));
  for (const value of ['system', 'light', 'dark']) assert.ok(html.includes('<option value="' + value + '"'), value);
  const head = html.split('</head>')[0];
  assert.match(head, /<script src="app\/js\/theme\.js"><\/script>/);
  assert.equal((html.match(/js\/theme\.js/g) || []).length, 1, 'loaded once');
});
