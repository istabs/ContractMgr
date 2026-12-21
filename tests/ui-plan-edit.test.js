// Editing a tender's plan on its page (M7): the controls of the workflow Gantt for each role and each kind of plan (no
// phases, one, all nine, empty due dates, a phase done, a closed tender, the year 9999, the side panel), the review
// (_plan_review.html) for every answer (a move, a drag of zero days, a drag past the start, past the year 9999, a
// stale base, no base, a role that may not edit, a tender gone, hostile values), Apply (accepted, the same twice, a file
// changed outside between the review and Apply, in the dues or elsewhere, each role, a folder open for reading, a
// failed write, the side panel, a tender deleted meanwhile) and Replan as M7 takes it over (the folder read again).
// Cancel sends nothing: the review writes nothing. The values against the original are plan-views-vectors.test.js.
// @relation(TND-0007, scope=file)
// @relation(TND-0016, scope=file)
// @relation(TND-0017, scope=file)
// @relation(TND-0018, scope=file)
// @relation(TND-0028, scope=file)
// @relation(UI-0016, scope=file)
// @relation(SEC-0004, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const IO = require('../app/js/toml-io.js');
const TP = require('../app/js/ui/pages/tenders.js');
const WF = require('../app/js/domain/workflow.js');
const { MemoryStorage } = require('../app/js/storage.js');

const s = (x) => String(x);
const KEYS = Object.keys(WF.PHASES);
const GO = '2026-01-01';
const PLANNED = { go: [null, GO], start: ['2026-01-11', null], reqs: ['2026-01-21', null], ismn: ['2026-02-10', null], prep: ['2026-03-12', null] };
const BASE = '2026-01-11,2026-01-21,2026-02-10,2026-03-12,,,,';

function tenderText(phases, extra = '') {
  const lines = ['aka = "Plano"', 'state = "go"', 'tender_type = "y1"', extra, '[phases]'];
  for (const [k, [due, real]] of Object.entries(phases)) {
    const f = [due ? 'due_on = ' + due : '', real ? 'real_on = ' + real : ''].filter(Boolean);
    if (f.length) lines.push(k + ' = { ' + f.join(', ') + ' }');
  }
  return lines.filter(Boolean).join('\n') + '\n';
}
const folder = (phases, extra) => H.folder({ types: [{ id: 'y1', code: 'cPub', phase_offsets: { start: 10, reqs: 20 } }], tenders: { t1: tenderText(phases, extra) } });
const page = (phases, opts = {}) => s(TP.detail.render(H.ctx(H.model(folder(phases, opts.extra)), Object.assign({ hash: '#/tenders/t1', who: 'e', today: '2026-01-15' }, opts))));
const handles = (out) => [...out.matchAll(/data-phase="(\w+)"[^>]*data-editable>/g)].map((x) => x[1]);
const nHandles = (out) => (out.match(/<span class="gw-handle" /g) || []).length;
const dues = (m) => KEYS.map((k) => (m.tender.get('t1').phases[k] || {}).due_on || null);
const texts = (st) => JSON.stringify(Object.keys(st.files).sort().map((p) => st.files[p].text));
const review = (ctx, values) => s(TP.detail.actions['plan-preview'](ctx, null, values));

// ---- the controls of the Gantt

test('controls: an editor and an administrator get Edit plan, Push and Squeeze, the hint and the review box; nobody else', () => {
  for (const who of ['a', 'e']) {
    const out = page(PLANNED, { who });
    assert.match(out, /<div class="gw-edit" data-plan-edit>\s*<button type="button" class="gw-edit-toggle" data-plan-toggle aria-expanded="false">Edit plan<\/button>\s*<span class="gw-modes" role="group" aria-label="Edit the plan" hidden>\s*<button type="button" class="gw-mode is-on" data-plan-mode="push" aria-pressed="true" title="Drag the end of a bar: the bars after it move along, keeping their length">Push<\/button>\s*<button type="button" class="gw-mode" data-plan-mode="squeeze" aria-pressed="false" title="Select a bar, then drag the end of the plan: that bar and the ones after it are scaled in proportion">Squeeze<\/button>\s*<\/span>\s*<span class="gw-edit-hint muted" data-plan-hint aria-live="polite"><\/span>\s*<\/div>\s*<div id="plan-review" class="gw-review-box" aria-live="polite"><\/div>/, who);
    assert.match(out, /<div class="gw-chart" data-t0="\d{4}-\d\d-\d\d" data-days="\d+" data-go="2026-01-01" data-base="2026-01-11,2026-01-21,2026-02-10,2026-03-12,,,,">/);
    assert.deepEqual(handles(out), ['start', 'reqs', 'ismn', 'prep'], who);
  }
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }, { who: 'e', readOnly: true }]) {
    const out = page(PLANNED, opts);
    assert.match(out, /<div class="gw-chart"/, JSON.stringify(opts));
    assert.doesNotMatch(out, /gw-edit|data-plan|gw-handle|data-editable|plan-review/, JSON.stringify(opts));
  }
  // the side panel draws the same controls
  const panel = s(TP.detail.render(Object.assign(H.ctx(H.model(folder(PLANNED)), { hash: '#/tenders/t1', who: 'e', today: '2026-01-15' }), { panel: true })));
  assert.match(panel, /^<div id="detail-body">/);
  assert.match(panel, /data-plan-edit/);
  assert.equal(nHandles(panel), 4);
});

test('controls: a handle at the end of each bar that can change, as a number, with the phase and its due date', () => {
  const out = page(PLANNED);
  for (const [k, name, due] of [['start', 'Início', '2026-01-11'], ['reqs', 'Requisitos', '2026-01-21'], ['ismn', 'ISMN', '2026-02-10'], ['prep', 'UMC', '2026-03-12']]) {
    const row = new RegExp('data-phase="' + k + '" data-name="' + name + '" data-due="' + due + '" data-real="" data-editable>[\\s\\S]*?<div class="gw-bar gw-planned" style="left:([\\d.]+)%;width:([\\d.]+)%"><\\/div>[\\s\\S]*?<span class="gw-handle" tabindex="0" role="slider" aria-label="End of ' + name + ', ' + due + '" style="left:([\\d.]+)%"><\\/span>').exec(out);
    assert.ok(row, k);
    assert.ok(Math.abs(+row[1] + +row[2] - +row[3]) < 0.002, k + ': the handle is at the end of the bar');
  }
  assert.doesNotMatch(out, /NaN|Infinity|undefined/);
});

test('controls: no phases, one, all nine, an empty due date, a phase done, a closed tender, no real Go, the year 9999', () => {
  assert.equal(nHandles(page({ go: [null, GO] })), 0, 'no phases: the chart and the box, no handle');
  assert.match(page({ go: [null, GO] }), /data-plan-edit/);
  assert.deepEqual(handles(page({ go: [null, GO], start: ['2026-01-11', null] })), ['start']);
  const nine = Object.fromEntries(KEYS.map((k, i) => [k, k === 'go' ? [null, GO] : ['2026-0' + (Math.floor(i / 3) + 2) + '-1' + (i % 3), null]]));
  const all = page(nine);
  assert.deepEqual(handles(all), KEYS.slice(1));
  assert.match(all, /data-base="2026-02-11,2026-02-12,2026-03-10,2026-03-11,2026-03-12,2026-04-10,2026-04-11,2026-04-12"/);
  // a bar after an empty due date has no start: no handle; the bars before it keep theirs
  assert.deepEqual(handles(page(Object.assign({}, PLANNED, { ismn: [null, null] }))), ['start', 'reqs']);
  // a phase done locks its bar and the ones before it
  assert.deepEqual(handles(page(Object.assign({}, PLANNED, { ismn: ['2026-02-10', '2026-02-09'] }), { today: '2026-02-15' })), ['prep']);
  // all done (a closed tender): the box, no handle
  const closed = page(Object.fromEntries(KEYS.map((k) => [k, ['2026-01-0' + (KEYS.indexOf(k) + 1), '2026-01-0' + (KEYS.indexOf(k) + 1)]])), { today: '2026-08-01' });
  assert.match(closed, /data-plan-edit/);
  assert.equal(nHandles(closed), 0);
  // dates out of order: a bar ending before it starts has no handle
  assert.deepEqual(handles(page(Object.assign({}, PLANNED, { reqs: ['2026-02-15', null] }))), ['start', 'reqs', 'prep']);
  // no real Go: the note, no box
  const nogo = page(Object.assign({}, PLANNED, { go: [GO, null] }));
  assert.match(nogo, /The Gantt chart starts at the real date of the Go phase/);
  assert.doesNotMatch(nogo, /data-plan-edit|gw-handle/);
  // the year 9999
  const far = page({ go: [null, '9999-11-01'], start: ['9999-12-01', null], reqs: ['9999-12-31', null] });
  assert.deepEqual(handles(far), ['start', 'reqs']);
  assert.doesNotMatch(far, /NaN|Infinity|undefined/);
});

test('place(): on an element, the same numbers in percent or pixels, and nothing else; validated before any is set', () => {
  const el = { style: {} };
  assert.equal(TP.place({ left: 12.5, width: 3 }, el), null);
  assert.deepEqual(el.style, { left: '12.5%', width: '3.0%' });
  TP.place({ left: 4, top: -2.5 }, el, 'px');
  assert.deepEqual(el.style, { left: '4.0px', width: '3.0%', top: '-2.5px' });
  for (const bad of [{ left: NaN }, { top: Infinity }, { left: '1px;background:url(x)' }, { color: 1 }, { left: 1, height: 2 }]) {
    const e = { style: {} };
    assert.throws(() => TP.place(bad, e), /not a position/, JSON.stringify(bad));
    assert.deepEqual(e.style, {}, 'nothing set');
  }
  assert.throws(() => TP.place({ left: 1 }, el, 'em'), /not a unit/);
  assert.throws(() => TP.place({ left: 1 }, null, 'vw;x'), /not a unit/);
  assert.equal(s(TP.place({ top: 1 })), ' style="top:1.0%"');
});

// ---- the review

test('review: a move is the window "You are updating base plan." with the move in its boxes, Apply and Cancel; nothing is written', async () => {
  const sh = await H.shell(folder(PLANNED), { who: 'e', today: '2026-01-15' });
  const before = texts(sh.repo.storage);
  const out = review(sh.make('#/tenders/t1'), { mode: 'push', phase: 'reqs', end: '2026-01-28', base: BASE });
  assert.equal(out, '<dialog class="gw-modal" data-plan-modal aria-labelledby="plan-modal-title">\n  <form method="post" data-form="plan-apply">\n' +
    '    <input type="hidden" name="mode" value="push"><input type="hidden" name="phase" value="reqs">\n' +
    '    <input type="hidden" name="end" value="2026-01-28"><input type="hidden" name="base" value="' + BASE + '">\n' +
    '    <p id="plan-modal-title">You are updating base plan.</p>\n    <div class="gw-modal-actions">\n      <button type="submit">Apply</button>\n' +
    '      <button type="button" data-plan-cancel>Cancel</button>\n    </div>\n  </form>\n</dialog>');
  assert.doesNotMatch(out, /<table/);
  // Cancel sends nothing: the review wrote nothing
  assert.equal(texts(sh.repo.storage), before);
  assert.equal(sh.log.done.length + sh.log.messages.length, 0);
});

test('review: a drag of zero days, past the start, past the year 9999, a stale or missing base, a role that may not edit, a tender gone', async () => {
  const sh = await H.shell(folder(PLANNED), { who: 'e', today: '2026-01-15' });
  const ctx = sh.make('#/tenders/t1');
  const err = (text) => '<p class="msg error">' + text + '</p>';
  assert.equal(review(ctx, { mode: 'push', phase: 'reqs', end: '2026-01-21', base: BASE }),
    '<p class="muted">Nothing changes: the dates are the same. <button type="button" data-plan-cancel>Close</button></p>');
  assert.equal(review(ctx, { mode: 'push', phase: 'reqs', end: '2026-01-11', base: BASE }), err('A bar lasts at least one day: its end must be after its start.'));
  assert.equal(review(ctx, { mode: 'squeeze', phase: 'reqs', end: '2026-01-13', base: BASE }), err('The plan can&#39;t end so early: 3 bars need at least 3 days from 2026-01-11.'));
  assert.equal(review(ctx, { mode: 'push', phase: 'reqs', end: '9999-12-31', base: BASE }), err('The due date of ISMN would be after the year 9999.'));
  assert.equal(review(ctx, { mode: 'push', phase: 'reqs', end: '10000-01-01', base: BASE }), err('The date must be a day, YYYY-MM-DD.'));
  assert.equal(review(ctx, { mode: 'push', phase: 'reqs', end: '2026-01-28', base: BASE.replace('01-21', '01-22') }),
    err('The due dates were changed by someone else meanwhile. Reload the page and try again.'));
  // no base sent (a hand-made request): no check, and the window's box is empty, as the original's
  assert.match(review(ctx, { mode: 'push', phase: 'reqs', end: '2026-01-28' }), /<input type="hidden" name="base" value="">/);
  assert.match(review(ctx, {}), /Choose Push or Squeeze\./);
  assert.match(review(ctx, undefined), /Choose Push or Squeeze\./);
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'e', readOnly: true }]) {
    const c = Object.assign(H.ctx(sh.repo.model, Object.assign({ hash: '#/tenders/t1' }, opts)), {});
    assert.equal(review(c, { mode: 'push', phase: 'reqs', end: '2026-01-28', base: BASE }), err('Only an editor or an administrator can do this.'), JSON.stringify(opts));
  }
  assert.equal(review(sh.make('#/tenders/zz'), { mode: 'push', phase: 'reqs', end: '2026-01-28', base: BASE }), err('That tender no longer exists.'));
  assert.equal(sh.log.messages.length, 0, 'the review says it in the box, not at the top of the page');
});

test('review: hostile values are text, in the message and in the boxes', async () => {
  const sh = await H.shell(folder(PLANNED), { who: 'e', today: '2026-01-15' });
  const ctx = sh.make('#/tenders/t1');
  for (const values of [{ mode: H.HOSTILE, phase: 'reqs', end: '2026-01-28' }, { mode: 'push', phase: '__proto__', end: '2026-01-28' },
    { mode: 'push', phase: 'reqs', end: '"><script>x</script>' }, { mode: 'push', phase: 'reqs', end: '2026-01-28', base: H.HOSTILE },
    { mode: 'push', phase: 'constructor', end: '2026-01-28' }, { mode: 'toString', phase: 'reqs', end: '2026-01-28' }]) {
    const out = review(ctx, values);
    assert.doesNotMatch(out, /<script>|<img|onerror=alert\(1\)>/, JSON.stringify(values));
    assert.match(out, /^<p class="msg error">/, JSON.stringify(values));
  }
  const data = TP.reviewData(ctx, { mode: 'push', phase: 'reqs', end: '2026-01-28', base: 7 });
  assert.equal(data.base, '7');
  assert.match(data.error, /changed by someone else/);
});

// ---- Apply

const shellOf = (phases, opts = {}) => H.shell(folder(phases, opts.extra), Object.assign({ who: 'e', today: '2026-01-15' }, opts));
const applyIn = (sh, values, ctx, form) => TP.detail.forms['plan-apply'](ctx || sh.make('#/tenders/t1'), values, form || null);
const MOVE = { mode: 'push', phase: 'reqs', end: '2026-01-28', base: BASE };

test('apply: "Due dates replaced: N changed." and the tender\'s page; only the due dates change; the window is closed first', async () => {
  const sh = await shellOf(Object.assign({}, PLANNED, { start: ['2026-01-11', '2026-01-09'] }));
  let closed = 0;
  const modal = { open: true, close() { closed++; this.open = false; } };
  await applyIn(sh, MOVE, null, { closest: (sel) => (sel === 'dialog' ? modal : null) });
  assert.equal(closed, 1);
  assert.deepEqual(sh.log.done, [['Due dates replaced: 3 changed.', '#/tenders/t1']]);
  assert.deepEqual(dues(sh.repo.model), [null, '2026-01-11', '2026-01-28', '2026-02-17', '2026-03-19', null, null, null, null]);
  const t = sh.repo.model.tender.get('t1');
  assert.equal(t.phases.start.real_on, '2026-01-09');
  assert.equal(t.phases.go.real_on, GO);
  assert.equal(t.aka, 'Plano');
  // the same again: the base is no longer the dates as they are
  await applyIn(sh, MOVE);
  assert.match(sh.log.messages[0].text, /changed by someone else meanwhile/);
  assert.deepEqual(sh.log.done[1], [null, null], 'refused: the chart is drawn again as it was');
  // without a base: nothing to change
  await applyIn(sh, { mode: 'push', phase: 'reqs', end: '2026-01-28' });
  assert.equal(sh.log.messages[1].text, 'Nothing to change: the dates are the same.');
  // nothing sent
  await applyIn(sh, {});
  assert.equal(sh.log.messages[2].text, 'Choose Push or Squeeze.');
  assert.equal(sh.log.done.filter((d) => d[0]).length, 1);
});

test('apply: a file changed outside between the review and Apply: the due dates refuse it; a change elsewhere is kept', async () => {
  const sh = await shellOf(PLANNED);
  const outside = (text) => sh.repo.storage.write('tenders/t1.toml', 'schema = 1\n' + text);
  // someone moved a due date: refused, the file keeps their change, the page shows it
  await outside(tenderText(Object.assign({}, PLANNED, { reqs: ['2026-01-22', null] })));
  const theirs = texts(sh.repo.storage);
  await applyIn(sh, MOVE);
  assert.equal(sh.log.messages[0].text, 'The due dates were changed by someone else meanwhile. Reload the page and try again.');
  assert.equal(texts(sh.repo.storage), theirs);
  assert.equal(sh.repo.model.tender.get('t1').phases.reqs.due_on, '2026-01-22', 'the folder was read again');
  assert.match(s(TP.detail.render(sh.make('#/tenders/t1'))), /data-base="2026-01-11,2026-01-22,2026-02-10,2026-03-12,,,,"/);
  // someone renamed it: the move is applied to the tender as it is now, their name kept
  await outside(tenderText(Object.assign({}, PLANNED, { reqs: ['2026-01-22', null] }), 'notes = "theirs"'));
  await applyIn(sh, Object.assign({}, MOVE, { base: '2026-01-11,2026-01-22,2026-02-10,2026-03-12,,,,' }));
  assert.deepEqual(sh.log.done.at(-1), ['Due dates replaced: 3 changed.', '#/tenders/t1']);
  assert.equal(sh.repo.model.tender.get('t1').notes, 'theirs');
  assert.equal(sh.repo.model.tender.get('t1').phases.prep.due_on, '2026-03-18');
  // deleted meanwhile
  await sh.repo.storage.remove('tenders/t1.toml');
  await applyIn(sh, MOVE);
  assert.equal(sh.log.messages.at(-1).text, 'That tender no longer exists.');
});

test('apply: a viewer, nobody, a folder open for reading and a failed write change nothing and say why', async () => {
  for (const who of ['v', null]) {
    const sh = await shellOf(PLANNED, { who });
    const before = texts(sh.repo.storage);
    await applyIn(sh, MOVE);
    assert.equal(sh.log.messages[0].text, 'Only an editor or an administrator can do this.', String(who));
    assert.equal(texts(sh.repo.storage), before);
  }
  const ro = new MemoryStorage(folder(PLANNED));
  ro.readOnly = true;
  const r = await shellOf(PLANNED, { storage: ro });
  await applyIn(r, MOVE);
  assert.equal(r.log.messages[0].text, 'The folder is open for reading only.');
  assert.deepEqual(dues(r.repo.model).slice(1, 5), ['2026-01-11', '2026-01-21', '2026-02-10', '2026-03-12']);
  class Failing extends MemoryStorage { async write() { throw new Error('disk full'); } }
  const f = await shellOf(PLANNED, { storage: new Failing(folder(PLANNED)) });
  const before = texts(f.repo.storage);
  await applyIn(f, MOVE);
  assert.equal(f.log.messages.length, 1);
  assert.match(f.log.messages[0].text, /disk full/);
  assert.equal(texts(f.repo.storage), before);
  assert.deepEqual(dues(f.repo.model).slice(1, 5), ['2026-01-11', '2026-01-21', '2026-02-10', '2026-03-12']);
});

test('apply: from the side panel it opens the tender\'s page, as the original redirects; past the year 9999 is refused', async () => {
  const sh = await shellOf(PLANNED);
  const ctx = Object.assign(sh.make('#/tenders/t1'), { panel: true });
  await applyIn(sh, MOVE, ctx);
  assert.deepEqual(sh.log.done, [['Due dates replaced: 3 changed.', '#/tenders/t1']]);
  const far = await shellOf({ go: [null, '9999-01-01'], start: ['9999-01-20', null], reqs: ['9999-02-20', null], ismn: ['9999-03-20', null] });
  await applyIn(far, { mode: 'push', phase: 'reqs', end: '9999-12-31', base: '9999-01-20,9999-02-20,9999-03-20,,,,,' });
  assert.equal(far.log.messages[0].text, 'The due date of ISMN would be after the year 9999.');
  assert.equal(far.repo.model.tender.get('t1').phases.reqs.due_on, '9999-02-20');
});

// ---- Replan, as M7 takes it over

test('replan: the folder is read again first: a real Go date changed outside is the one used; refusals draw the detail again', async () => {
  const sh = await shellOf({ go: [null, GO] });
  await sh.repo.storage.write('tenders/t1.toml', 'schema = 1\n' + tenderText({ go: [null, '2026-03-01'] }));
  await TP.detail.forms.replan(sh.make('#/tenders/t1'), {});
  assert.deepEqual(sh.log.done, [['Replanned: 2 due dates set.', null]]);
  assert.deepEqual(dues(sh.repo.model).slice(0, 4), [null, '2026-03-11', '2026-03-21', null]);
  // the type removed outside: refused, and the page drawn again shows the tender as it is now
  await sh.repo.storage.write('tenders/t1.toml', 'schema = 1\n' + tenderText({ go: [null, GO] }).replace('tender_type = "y1"\n', ''));
  await TP.detail.forms.replan(sh.make('#/tenders/t1'), {});
  assert.equal(sh.log.messages[0].text, 'Choose the procedure type first.');
  assert.deepEqual(sh.log.done[1], [null, null]);
  assert.equal(sh.repo.model.tender.get('t1').tender_type, null);
  // a viewer, a folder open for reading, a failed write
  const v = await shellOf({ go: [null, GO] }, { who: 'v' });
  await TP.detail.forms.replan(v.make('#/tenders/t1'), {});
  assert.equal(v.log.messages[0].text, 'Only an editor or an administrator can do this.');
  const ro = new MemoryStorage(folder({ go: [null, GO] }));
  ro.readOnly = true;
  const r = await shellOf({ go: [null, GO] }, { storage: ro });
  await TP.detail.forms.replan(r.make('#/tenders/t1'), {});
  assert.equal(r.log.messages[0].text, 'The folder is open for reading only.');
  class Failing extends MemoryStorage { async write() { throw new Error('disk full'); } }
  const f = await shellOf({ go: [null, GO] }, { storage: new Failing(folder({ go: [null, GO] })) });
  await TP.detail.forms.replan(f.make('#/tenders/t1'), {});
  assert.match(f.log.messages[0].text, /disk full/);
  assert.deepEqual(dues(f.repo.model), [null, null, null, null, null, null, null, null, null]);
  assert.equal(IO.serialize('tender', Object.assign({}, f.repo.model.tender.get('t1'), { id: undefined })).includes('due_on'), false);
});

test('the detail page has the plan\'s action and form', () => {
  assert.equal(typeof TP.detail.actions['plan-preview'], 'function');
  assert.equal(typeof TP.detail.forms['plan-apply'], 'function');
  assert.equal(typeof TP.detail.forms.replan, 'function');
});
