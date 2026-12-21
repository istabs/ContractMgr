// Every page uses the width of the window (UI-0027): shell.css lifts the original's cap on main (app.css, copied
// unchanged), and no stylesheet loaded after it puts a cap back on every page.
// @relation(UI-0027, scope=file)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const noComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
// the declarations of the rules whose selector is exactly `main`
const mainRules = (css) => [...noComments(css).matchAll(/(^|\})\s*main\s*\{([^}]*)\}/g)].map((m) => m[2]);
const sheets = () => [...read('index.html').matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);

test('shell.css lets main run to the width of the window', () => {
  const rules = mainRules(read('app/css/shell.css'));
  assert.ok(rules.some((r) => /max-width:\s*none/.test(r)), 'main { max-width: none; } in shell.css');
});

test('shell.css is loaded after the original app.css, so its rule wins', () => {
  const list = sheets();
  assert.ok(list.indexOf('app/css/app.css') >= 0 && list.indexOf('app/css/shell.css') > list.indexOf('app/css/app.css'));
});

test('no stylesheet after shell.css caps main again on every page', () => {
  const list = sheets();
  for (const href of list.slice(list.indexOf('app/css/shell.css') + 1)) {
    for (const r of mainRules(read(href))) assert.doesNotMatch(r, /max-width:\s*(?!none)/, href);
  }
});

test('the original app.css still holds main to 72rem (it stays as copied)', () => {
  assert.ok(mainRules(read('app/css/app.css')).some((r) => /max-width:\s*72rem/.test(r)));
});

test('forms and journal text keep their own width', () => {
  const css = noComments(read('app/css/app.css'));
  assert.match(css, /form\.narrow\s*\{\s*max-width:\s*22rem/);
  assert.match(css, /\.journal-body\s*\{[^}]*max-width:\s*60rem/);
});
