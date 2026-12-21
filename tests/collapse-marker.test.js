// Port of the original's config/tests/test_collapse_marker.py: the marker of a collapsible section is a drawn chevron
// in the accent colour, after the title, turning between right and down (app.css, copied unchanged).
// @relation(UI-0006, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const CSS = fs.readFileSync(path.join(__dirname, '../app/css/app.css'), 'utf8');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function rule(selector) {
  const m = new RegExp(esc(selector) + '\\s*\\{([^}]*)\\}').exec(CSS);
  assert.ok(m, selector);
  return m[1];
}
const CLOSED = 'details.collapsible > summary::before';
const OPEN = 'details.collapsible[open] > summary::before';

test('the marker is a drawn chevron, not a glyph', () => {
  const r = rule(CLOSED);
  assert.ok(r.includes('content: ""'));
  assert.match(r, /border-width:\s*0 2px 2px 0/);
});

test('it stands out and keeps its size in a narrow row', () => {
  const r = rule(CLOSED);
  assert.ok(r.includes('var(--accent)'));
  assert.ok(r.includes('flex: none'));
  assert.ok(Number(/width:\s*([\d.]+)rem/.exec(r)[1]) >= 0.5);
});

test('closed points right and open points down', () => {
  assert.match(rule(CLOSED), /rotate\(-45deg\)/);
  assert.match(rule(OPEN), /rotate\(45deg\)/);
});

test('it is flat and turns between its two positions', () => {
  for (const sel of [CLOSED, OPEN]) {
    const r = rule(sel);
    for (const forbidden of ['shadow', 'perspective', 'rotateX', 'rotateY', 'rotate3d', 'translate3d', 'gradient', 'border-radius']) assert.ok(!r.includes(forbidden), sel + ' ' + forbidden);
  }
  const d = /transition:\s*transform\s+([\d.]+)s/.exec(rule(CLOSED));
  assert.ok(d);
  assert.ok(Number(d[1]) >= 0.15 && Number(d[1]) <= 0.5);
});

test('motion is switched off when the person asks', () => {
  assert.match(CSS, /prefers-reduced-motion: reduce\)\s*\{[^}]*summary::before[^}]*transition: none/);
});

test('the marker comes after the title and before the rest', () => {
  const order = (r) => Number(/order:\s*(\d+)/.exec(r)[1]);
  const title = order(rule('details.collapsible > summary h2, details.collapsible > summary h3'));
  const marker = order(rule(CLOSED));
  const rest = order(rule('details.collapsible > summary > :not(h2):not(h3)'));
  assert.ok(title < marker && marker < rest);
});

test('it is centred on the heading line', () => {
  assert.ok(rule('details.collapsible > summary').includes('align-items: center'));
  assert.match(rule('details.collapsible > summary h2, details.collapsible > summary h3'), /margin:\s*([\d.]+rem) 0;/);
});
