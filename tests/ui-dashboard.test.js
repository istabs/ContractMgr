// The Dashboard page (ui/pages/reports.js renderHome, M8b) read value by value against a folder whose every number is
// different, so that a tile, a card or a list that shows the wrong number, or no number, fails (M9, audit F8). The
// markup is the original's dashboard/templates/dashboard/dashboard.html; the numbers its dashboard/services.py.
// The Budget and Fulfilment pages' year from the address and the Year box, and the Durations buttons, at the end.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const P = require('../app/js/ui/pages/reports.js');
const R = require('../app/js/ui/router.js');
const C = require('../app/js/domain/reports/common.js');
const DASH = require('../app/js/domain/reports/dashboard.js');
const DURATIONS = require('../app/js/domain/reports/durations.js');
const MODEL = require('../app/js/model.js');
const { files } = require('./example.js');

const TODAY = '2026-12-10';
const draw = (page, m, hash, opts = {}) => String(P[page].render(H.ctx(m, Object.assign({ hash, today: TODAY }, opts))));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Tenders: 2 in Lead, 2 in Go, 1 in Tramitação (with the visas due after the at-risk contract's planned start), 1
// archived in Go (not counted). Contracts: nine in force ending in the next six months with no continuity, worth
// 100,00 € each; one planned for 2027-01-01 from the tender in Tramitação (at risk); one archived in force.
function folder() {
  const contracts = {};
  for (let i = 1; i <= 9; i++) contracts['e' + i] = 'number = "' + i + '/E/2026"\nvalue = "100.00"\nstarts_on = 2026-01-01\nends_on = 2027-0' + (i < 6 ? 1 : 2) + '-1' + i + '\n';
  contracts.r = 'number = "R/2027"\naka = "Risky"\ntender = "t"\nstarts_on = 2027-01-01\nends_on = 2027-12-31\n';
  contracts.z = 'number = "Z"\nvalue = "5000.00"\nstarts_on = 2026-01-01\nends_on = 2027-01-15\narchived = true\n';
  return H.folder({
    contracts,
    tenders: {
      l1: 'state = "lead"\n', l2: 'state = "lead"\n', g1: 'state = "go"\n', g2: 'state = "go"\n', gz: 'state = "go"\narchived = true\n',
      t: 'internal_id = "T-9"\nstate = "tramitacao"\n[phases]\ndone = { due_on = 2027-03-01 }\n'
    }
  });
}
const m = H.model(folder());

// @relation(DSH-0002, scope=function)
// @relation(DSH-0003, scope=function)
test('dashboard page: the two tiles give the counts, the detail of Lead and Tramitação and the value in force', () => {
  const out = draw('home', m, '#/');
  assert.match(out, /<div class="db-tile-value">3<\/div>\s*<div class="db-tile-detail">2 in Lead · 1 in Tramitação<\/div>/);
  assert.match(out, /<div class="db-tile-value">9<\/div>\s*<div class="db-tile-detail">900,00\u00a0€ contracted<\/div>/);
});

// @relation(DSH-0002, scope=function)
test('dashboard page: each step of the funnel shows its count, a bar of its height and its name', () => {
  const out = draw('home', m, '#/');
  const step = (count, height, name) => new RegExp('<span class="db-step' + (count ? '' : ' db-step-zero') + '">\\s*<span class="db-step-count">' + count +
    '</span>\\s*<span class="db-step-bar" style="height: ' + height + 'px"></span>\\s*<span class="db-step-name">' + name + '</span>');
  assert.match(out, step(2, 48, 'Lead'));
  assert.match(out, step(2, 48, 'Go'));
  assert.match(out, step(1, 24, 'Tramitação'));
  assert.match(out, step(0, 4, 'Start'));
  assert.equal((out.match(/class="db-step-count"/g) || []).length, DASH.FUNNEL.length);
});

// @relation(DSH-0004, scope=function)
test('dashboard page: eight contracts ending are listed with their end, and "… and 1 more."', () => {
  const out = draw('home', m, '#/');
  assert.match(out, /Ending in the next 6 months with no continuity \(9\)/);
  assert.equal((out.match(/<span class="db-row-meta">ends /g) || []).length, 8);
  assert.match(out, /<a class="db-row-nr" href="#\/contracts\/e1">1\/E\/2026<\/a>[\s\S]*?<span class="db-row-meta">ends 2027-01-11<\/span>/);
  assert.match(out, /<div class="db-empty">… and 1 more\.<\/div>/);
  assert.doesNotMatch(out, /e9">/);
  // with eight, no "more"
  const f = folder(); delete f['contracts/e9.toml'];
  assert.doesNotMatch(draw('home', H.model(f), '#/'), /and \d+ more/);
});

// @relation(DSH-0005, scope=function)
test('dashboard page: a contract at risk says its planned start, the delay, the estimated end and links its tender', () => {
  const out = draw('home', m, '#/');
  const risk = DASH.overview(m, TODAY).at_risk;
  assert.equal(risk.length, 1);
  const r = risk[0];
  assert.ok(r.delay > 0);
  assert.match(out, /Contracts at risk \(tender ending after the planned start\) \(1\)/);
  assert.match(out, new RegExp('<a class="db-row-nr" href="#/contracts/r">R/2027</a>\\s*<span class="db-row-name">Risky</span>[\\s\\S]*?<span class="db-row-meta">planned 2027-01-01 · ' +
    r.delay + ' d late · estimated ' + r.estimated + '\\s*· <a href="#/tenders/t">' + esc(C.tenderTitle(r.tender)) + '</a></span>'));
});

// @relation(DSH-0006, scope=function)
test('dashboard page: the funnel opens the Procurement Workflow, the tiles the lists of tenders and contracts', () => {
  const out = draw('home', m, '#/');
  assert.match(out, new RegExp('<a class="db-funnel" href="' + R.href('workflow') + '" title="Open the procurement workflow">'));
  assert.match(out, new RegExp('<a class="db-tile-link" href="' + R.href('tenders:list') + '">Active tenders</a>'));
  assert.match(out, new RegExp('<a class="db-tile-link" href="' + R.href('contracts:list') + '">Contracts in force</a>'));
});

// @relation(DSH-0006, scope=function)
// @relation(FUL-0003, scope=function)
// @relation(DUR-0003, scope=function)
test('dashboard page: the five cards with their icon, link and sum; the three buttons under them', () => {
  const out = draw('home', m, '#/');
  const card = (href, title, sum) => new RegExp('<a class="db-map" href="' + esc(href) + '">\\s*<span class="db-map-head"><span class="db-icon" aria-hidden="true"><svg[^>]*>[\\s\\S]*?</svg></span><span class="db-map-title">' +
    title + '</span></span>\\s*<span class="db-map-text">[^<]*</span>\\s*<span class="db-map-sum">' + sum + '</span>');
  assert.match(out, card('#/gantt', 'Contracts Gantt', '9 in force · 3 active tenders'));
  assert.match(out, card('#/workflow', 'Procurement Workflow', '3 active · 2 in Lead'));
  assert.match(out, card('#/priority', 'Procurement Priority', '1 contract at risk'));
  assert.match(out, card('#/budget', 'Budget', '[^<]* in 2027'));
  assert.match(out, card(R.href('todos:list'), 'Todos', '0 open · 0 overdue'));
  assert.match(out, /<a class="db-link" href="#\/activity">Activity report<\/a>\s*<a class="db-link" href="#\/fulfilment">Fulfilment Plan<\/a>\s*<a class="db-link" href="#\/durations">Duration by procedure type<\/a>/);
  // two at risk: "contracts", plural
  const f = folder(); f['contracts/r2.toml'] = 'schema = 1\nnumber = "R2"\ntender = "t"\nstarts_on = 2027-02-01\nends_on = 2027-12-31\n';
  assert.match(draw('home', H.model(f), '#/'), /<span class="db-map-sum">2 contracts at risk<\/span>/);
});

// ---- the Budget and the Fulfilment Plan: the year of the address, and the Year box that goes to it (BUD-0001,
// FUL-0001; the original's budget.js submits ?year=, views.py budget reads it)

const example = MODEL.build(files());

// @relation(BUD-0001, scope=function)
// @relation(FUL-0001, scope=function)
// a year with no charge is not offered (the original's budget.py build: `year if year in years else ...`)
test('budget and fulfilment: the year asked in the address is the year drawn; an absent one, or one with no charge, is the default', () => {
  assert.match(draw('budget', example, '#/budget?year=2025'), /<h1>Budget · 2025<\/h1>/);
  assert.match(draw('budget', example, '#/budget?year=2026'), /<h1>Budget · 2026<\/h1>/);
  assert.match(draw('budget', example, '#/budget'), /<h1>Budget · 2027<\/h1>/);
  assert.match(draw('budget', example, '#/budget?year=2030'), /<h1>Budget · 2027<\/h1>/);
  assert.match(draw('fulfilment', example, '#/fulfilment?year=2025'), /<h1>Fulfilment Plan · 2025<\/h1>/);
  assert.match(draw('fulfilment', example, '#/fulfilment'), /<h1>Fulfilment Plan · 2026<\/h1>/);
});

// @relation(BUD-0001, scope=function)
// @relation(FUL-0001, scope=function)
test('budget and fulfilment: the Year box goes to the page\'s address with that year', () => {
  let host = null;
  global.CM = { draw: { budget: (holder, data, h) => { host = h; } } };
  try {
    for (const [page, hash, to] of [['budget', '#/budget?year=2027', '#/budget?year=2031'], ['fulfilment', '#/fulfilment', '#/fulfilment?year=2031']]) {
      const gone = [];
      draw(page, example, hash);
      const ctx = Object.assign(H.ctx(example, { hash, today: TODAY }), { go: (h) => gone.push(h) });
      P[page].mount({ querySelector: (q) => (q === '#budget-root' ? {} : null) }, ctx);
      host.year(2031);
      assert.deepEqual(gone, [to], page);
    }
  } finally { delete global.CM; }
});

// ---- Durations: a button per procedure type with its count of tenders, the chosen one marked (DUR-0001;
// the original's durations.html, `{{ b.code }} ({{ b.count }})` and `cd-on`)

// @relation(DUR-0001, scope=function)
test('durations: each type\'s button gives its count; only the chosen one is marked', () => {
  const data = DURATIONS.build(example, null);
  assert.ok(data.buttons.length >= 2);
  for (const b of data.buttons) {
    const out = draw('durations', example, '#/durations?type=' + encodeURIComponent(b.code));
    assert.equal((out.match(/class="cd-button cd-on"/g) || []).length, 1, b.code);
    assert.match(out, new RegExp('<a class="cd-button cd-on" href="' + esc(R.href('durations', {}, { type: b.code })) + '"[^>]*>' + esc(b.code) + ' \\(' + b.count + '\\)</a>'));
    for (const o of data.buttons.filter((x) => x !== b)) assert.match(out, new RegExp('<a class="cd-button" href="[^"]*"[^>]*>' + esc(o.code) + ' \\(' + o.count + '\\)</a>'));
  }
  assert.ok(data.buttons.some((b) => b.count > 0), 'a count that is not 0');
});
