// The Activity report's page (ui/pages/reports.js renderActivity and slides, M8b) read slide by slide against a folder
// that fills every block of the deck, so that a block left out, shown when it has nothing, or showing the wrong number
// fails (M9, audit F8). The markup is the original's dashboard/templates/dashboard/activity.html and
// _activity_slides.html, the numbers its dashboard/activity.py.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const P = require('../app/js/ui/pages/reports.js');

const TODAY = '2026-12-10'; // a Thursday (the slides name the days in Portuguese, as the original's |date:"D d/m" in pt-pt)
const RANGE = '&period=custom&from=2026-12-01&to=2026-12-10'; // ten days: a bar per day, Saturday 5 and Sunday 6
const draw = (m, hash, opts = {}) => String(P.activity.render(H.ctx(m, Object.assign({ hash, today: TODAY }, opts))));
const slidesOf = (out) => out.split('<section class="ar-slide').slice(1);
const titles = (out) => slidesOf(out).map((s) => (s.match(/class="ar-(?:title|cover-title)[^"]*">([\s\S]*?)<\/div>/) || [])[1]);

// JPM (person p): the focal point NP of tender t (two entries and a change of state in the period) and of tender i
// (nothing: idle), the manager of contract c (a todo done and a note) and of contract k (no entry: idle); one
// highlight of JPM in the period, one of EDI. The note of contract c has a due date written by hand (a warning of
// the loader): a note shows none.
function folder() {
  return H.folder({
    people: [{ id: 'p', ref: 'JPM', name: 'João' }],
    tenders: {
      t: 'internal_id = "T-1"\naka = "Portal"\nstate = "go"\nfocal_np = "p"\nprice_base = "1000.00"\nstate_due = 2027-01-31\n' +
        '[[journal]]\nid = "1"\ndate = 2026-12-02\nauthor = "p"\ncreated_at = 2026-12-02T10:00:00Z\ndescription = "Kick-off"\n' +
        '[[journal]]\nid = "2"\ndate = 2026-12-05\nauthor = "p"\ncreated_at = 2026-12-05T10:00:00Z\ndescription = "Saturday work"\n' +
        '[[events]]\nid = "1"\nat = 2026-12-03T10:00:00Z\nauthor = "JPM"\nfrom_state = "lead"\nto_state = "go"\ntext = "Lead → Go"\n',
      i: 'internal_id = "T-2"\nstate = "lead"\nfocal_np = "p"\n'
    },
    contracts: {
      c: 'number = "7/C/2026"\naka = "Support"\nmanager = "p"\nvalue = "500.00"\nstarts_on = 2026-01-01\nends_on = 2027-12-31\n' +
        '[[journal]]\nid = "1"\ndate = 2026-12-01\nauthor = "p"\nkind = "todo"\nowner = "p"\ndue = 2026-12-31\ndone_at = 2026-12-04T10:00:00Z\ncreated_at = 2026-12-01T10:00:00Z\ndescription = "Order the licences"\n' +
        '[[journal]]\nid = "2"\ndate = 2026-12-08\nauthor = "p"\ndue = 2027-02-02\ncreated_at = 2026-12-08T10:00:00Z\ndescription = "Weekly meeting"\n',
      k: 'number = "8/C/2026"\naka = "Quiet"\nmanager = "p"\nstarts_on = 2026-01-01\nends_on = 2027-06-30\n'
    },
    extra: { 'highlights.toml': 'schema = 1\n[[highlights]]\nid = "h1"\nuser = "JPM"\ndate = "2026-12-09"\ntext = "Budget approved"\ncreated_at = "2026-12-09T10:00:00Z"\n' +
      '[[highlights]]\nid = "h2"\nuser = "EDI"\ndate = "2026-12-09"\ntext = "Not of JPM"\ncreated_at = "2026-12-09T10:00:00Z"\n' }
  });
}
const m = H.model(folder());
const full = draw(m, '#/activity?user=JPM' + RANGE);

// @relation(ACT-0001, scope=function)
// @relation(ACT-0006, scope=function)
// @relation(ACT-0008, scope=function)
test('activity page: the deck has every block, in the original\'s order', () => {
  assert.deepEqual(titles(full), ['Procurement + Project Management', 'Summary of the period', 'Procurement', 'Changes of state',
    'Activity by workflow state', '<a href="#/tenders/t">Portal</a>', 'Tenders assigned with no changes (1)', 'Project Management',
    'Activity by contract state', '<a href="#/contracts/c">Support</a>', 'Contracts managed with no entries (1)', 'Highlights', 'Highlights']);
  assert.doesNotMatch(full, /No activity/);
});

// @relation(ACT-0001, scope=function)
// @relation(ACT-0006, scope=function)
test('activity page: the tiles of the summary count the tenders, the contracts and the changes of state', () => {
  assert.match(full, /<div class="ar-tile-value">1<\/div><div class="ar-tile-label">Tenders<\/div>/);
  assert.match(full, /<div class="ar-tile-value">1<\/div><div class="ar-tile-label">Contracts<\/div>/);
  assert.match(full, /<div class="ar-tile-value">1<\/div><div class="ar-tile-label">Changes of state<\/div>/);
  // two of each: the numbers are the counts, not a constant
  const f = folder();
  f['tenders/u.toml'] = 'schema = 1\ninternal_id = "T-3"\nstate = "go"\nfocal_np = "p"\n[[journal]]\nid = "9"\ndate = 2026-12-02\nauthor = "p"\ncreated_at = 2026-12-02T10:00:00Z\ndescription = "x"\n' +
    '[[events]]\nid = "1"\nat = 2026-12-04T10:00:00Z\nfrom_state = "lead"\nto_state = "go"\ntext = "x"\n';
  f['contracts/d.toml'] = 'schema = 1\nnumber = "9"\nmanager = "p"\n[[journal]]\nid = "1"\ndate = 2026-12-02\nauthor = "p"\ncreated_at = 2026-12-02T10:00:00Z\ndescription = "y"\n';
  const two = draw(H.model(f), '#/activity?user=JPM' + RANGE);
  for (const label of ['Tenders', 'Contracts', 'Changes of state']) assert.match(two, new RegExp('<div class="ar-tile-value">2</div><div class="ar-tile-label">' + label + '</div>'), label);
});

// @relation(ACT-0003, scope=function)
test('activity page: a bar per day, the weekend marked, each with the entries of its day', () => {
  const summary = slidesOf(full)[1];
  assert.equal((summary.match(/class="ar-bar-row/g) || []).length, 10);
  assert.match(summary, /<div class="ar-bar-row ar-weekend"><span class="ar-bar-label">Sat 05\/12<\/span>[\s\S]*?<span class="ar-bar-value">1<\/span>/);
  assert.match(summary, /<div class="ar-bar-row ar-weekend"><span class="ar-bar-label">Sun 06\/12<\/span>/);
  assert.match(summary, /<div class="ar-bar-row"><span class="ar-bar-label">Tue 01\/12<\/span>[\s\S]*?<span class="ar-bar-value">1<\/span>/);
  assert.equal((summary.match(/ar-weekend/g) || []).length, 2);
});

// @relation(ACT-0001, scope=function)
test('activity page: the changes of state, the activity by state, and a slide per tender with its state, base price and due date', () => {
  const s = slidesOf(full);
  assert.match(s[3], /<span class="ar-when">Qui 03\/12<\/span> <span class="ar-ev-proc">Portal<\/span> <a href="#\/tenders\/t">Lead → Go<\/a>/);
  assert.match(s[4], /<span class="ar-bar-label">Go \(1 tenders\)<\/span>[\s\S]*<span class="ar-bar-value">2<\/span>/);
  assert.match(s[5], /<div class="ar-proc-meta">Go · base price 1\.000,00\u00a0€ · completion due 2027-01-31<\/div>/);
  assert.match(s[5], /Kick-off[\s\S]*Saturday work/);
  assert.match(s[6], /<a href="#\/tenders\/i">T-2<\/a>/);
  assert.match(s[2], /<div class="ar-cover-sub">1 tender · 2 entries<\/div>/);
});

// @relation(ACT-0006, scope=function)
// @relation(ACT-0007, scope=function)
test('activity page: Project Management, a slide per contract with its value and end, a done todo ends with the day done', () => {
  const s = slidesOf(full);
  assert.match(s[7], /<div class="ar-cover-title">Project Management<\/div>\s*<div class="ar-cover-sub">1 contract · 2 entries<\/div>/);
  assert.match(s[8], /<span class="ar-bar-label">Active \(1 contract\)<\/span>[\s\S]*<span class="ar-bar-value">2<\/span>/);
  assert.match(s[9], /<div class="ar-proc-meta">Active · value 500,00\u00a0€ · contractual end 2027-12-31<\/div>/);
  // a todo done: its day done, not its due date; a note: no date, even with a due date written by hand
  assert.match(s[9], /<span class="ar-todo">Todo<\/span> <span>Order the licences<\/span> <span class="ar-ev-proc ar-todo-state">· 2026-12-04<\/span>/);
  assert.doesNotMatch(s[9], /2026-12-31<\/span>/);
  assert.match(s[9], /<span>Weekly meeting<\/span><\/li>/);
  assert.match(s[10], /<a href="#\/contracts\/k">Quiet<\/a> <span class="ar-ev-proc">· contractual end 2027-06-30<\/span>/);
});

// @relation(ACT-0008, scope=function)
test('activity page: the highlights of the user only, after their cover; a period with only highlights is not "No activity"', () => {
  const s = slidesOf(full);
  assert.match(s[11], /<div class="ar-cover-sub">1 highlight<\/div>/);
  assert.match(s[12], /<span class="ar-when">Qua 09\/12<\/span> <span>Budget approved<\/span>/);
  assert.doesNotMatch(full, /Not of JPM/);
  // EDI has a highlight and nothing else: the deck has it, and no "No activity"
  const edi = draw(m, '#/activity?user=EDI' + RANGE);
  assert.match(edi, /<span>Not of JPM<\/span>/); // EDI's own note, whatever its text says
  assert.doesNotMatch(edi, /No activity/);
});

// @relation(ACT-0001, scope=function)
// @relation(ACT-0006, scope=function)
test('activity page: a user with nothing in the period gets the cover, the summary and "No activity", and no section', () => {
  const out = draw(m, '#/activity?user=JPM&period=custom&from=2025-01-01&to=2025-01-10');
  const t = titles(out);
  assert.deepEqual(t.filter((x) => !/Tenders assigned|Contracts managed|Procurement$|^Project Management$/.test(x)),
    ['Procurement + Project Management', 'Summary of the period', 'No activity']);
  assert.match(out, /No journal entries of JPM in this period\./);
  // only the idle lists are left, under their covers
  assert.ok(t.includes('Tenders assigned with no changes (2)') && t.includes('Procurement'));
  assert.ok(t.includes('Contracts managed with no entries (2)') && t.includes('Project Management'));
  // somebody with no tender and no contract: no section at all
  const none = titles(draw(m, '#/activity?user=EDI&period=custom&from=2025-01-01&to=2025-01-10'));
  assert.deepEqual(none, ['Procurement + Project Management', 'Summary of the period', 'No activity']);
});

// @relation(ACT-0005, scope=function)
// @relation(ACT-0001, scope=function)
test('activity page: the Present button; the default user is the person using the page', () => {
  assert.match(full, /<button type="button" id="ar-present" class="ar-present">Present<\/button>/);
  // no user in the address: the person chosen in Who am I? (EDI) when the report knows them, though AAA sorts first
  const people = H.folder({ people: [{ id: 'p', ref: 'AAA' }], contracts: { c: 'number = "1"\nmanager = "p"\n' },
    extra: { 'highlights.toml': 'schema = 1\n[[highlights]]\nid = "h"\nuser = "EDI"\ndate = "2026-12-09"\ntext = "t"\ncreated_at = "2026-12-09T10:00:00Z"\n' } });
  const mm = H.model(people);
  assert.match(draw(mm, '#/activity', { who: 'e' }), /<option value="EDI" selected>EDI<\/option>/);
  assert.match(draw(mm, '#/activity', { who: 'v' }), /<option value="AAA" selected>AAA<\/option>/, 'not a user: the first');
});

// @relation(ACT-0010, scope=function)
test('activity page: the selectors go to the address of the report with what was chosen', () => {
  let host = null;
  global.CM = { draw: { activity: (el, h) => { host = h; return () => {}; } } };
  try {
    const gone = [];
    const ctx = Object.assign(H.ctx(m, { hash: '#/activity', today: TODAY }), { go: (h) => gone.push(h) });
    P.activity.mount({ querySelector: (q) => (q === '#ar' ? {} : null) }, ctx);
    host.go({ user: 'JPM', period: 'month', month: '2026-11' });
    assert.deepEqual(gone, ['#/activity?user=JPM&period=month&month=2026-11']);
  } finally { delete global.CM; }
});

// the highlights page lists the notes of the user only (the original's highlights view, user__iexact)
// @relation(ACT-0008, scope=function)
test('highlights page: only the user\'s notes, matched ignoring case', () => {
  const out = String(P.highlights.render(H.ctx(m, { hash: '#/activity/highlights?user=jpm&from=2026-12-01&to=2026-12-31', today: TODAY })));
  assert.match(out, /<td>Budget approved<\/td>/);
  assert.doesNotMatch(out, /Not of JPM/);
});
