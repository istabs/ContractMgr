// The budgeting area of a contract's page (_budget.html, M7) and its three saves, against a folder in memory: each
// role, nobody chosen, a folder open for reading, the question before replacing a forecast, the boxes as Django writes
// a Decimal (decimal_text), no term, a term of one day and of more than ten years, years before and after the term,
// periods outside the term and written another way in the file, hostile keys from the folder, a contract that is
// gone, a refusal shown once inside the area, a failed write and a declined question. The values after each step are
// checked against the original's pages in budget-views-vectors.test.js.
// @relation(CTR-0014, scope=file)
// @relation(CTR-0015, scope=file)
// @relation(CTR-0016, scope=file)
// @relation(CTR-0034, scope=file)
// @relation(UI-0016, scope=file)
// @relation(STO-0007, scope=file)
// @relation(SEC-0004, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const C = require('../app/js/ui/pages/contracts.js');
const MONEY = require('../app/js/domain/money.js');
const { MemoryStorage } = require('../app/js/storage.js');

const HASH = '#/contracts/c1';
// a contract file with `charges` [[key, forecast, plan, real]]
function file(fields, charges = []) {
  const head = Object.entries(Object.assign({ number: '1' }, fields)).map(([k, v]) => k + ' = ' + (/_on$|^contract_date$/.test(k) ? v : JSON.stringify(v)));
  const rows = charges.map(([key, f, p, r]) => '\n[[charges]]\nkey = ' + JSON.stringify(key) + [['forecast', f], ['plan', p], ['real', r]]
    .filter((x) => x[1] !== null && x[1] !== undefined).map((x) => '\n' + x[0] + ' = "' + x[1] + '"').join(''));
  return head.join('\n') + '\n' + rows.join('\n') + '\n';
}
const folder = (contracts, extra) => H.folder(Object.assign({ contracts }, extra || {}));
const areaOf = (out) => { const s = String(out); return s.slice(s.indexOf('<section id="budget"'), s.indexOf('</section>', s.indexOf('<section id="budget"')) + 10); };
const draw = (m, opts) => areaOf(C.detail.render(H.ctx(m, Object.assign({ hash: HASH }, opts))));
const inputs = (area) => [...area.matchAll(/<input name="([^"]*)" value="([^"]*)"/g)].map((x) => x[1] + '=' + x[2]);
const years = (area) => [...area.matchAll(/<tr>\s*<td>(\d+)/g)].map((x) => +x[1]);
const TERM = { value: '1000.00', starts_on: '2026-01-01', ends_on: '2027-12-31' };

test('decimal_text: an amount as Django writes a Decimal of two places in Portuguese', () => {
  assert.equal(MONEY.decimal_text(null), '');
  assert.equal(MONEY.decimal_text(undefined), '');
  assert.equal(MONEY.decimal_text(0), '0,00');
  assert.equal(MONEY.decimal_text(1), '0,01');
  assert.equal(MONEY.decimal_text(123450), '1234,50', 'no thousands separator');
  assert.equal(MONEY.decimal_text(99999999999999), '999999999999,99', 'the largest amount');
  assert.equal(MONEY.decimal_text(-5), '-0,05');
  assert.throws(() => MONEY.decimal_text(1.5), /Write the value/);
  assert.throws(() => MONEY.decimal_text(2 ** 60), /Write the value/);
  for (const c of [0, 1, 99, 100, 123450, 99999999999999]) assert.equal(MONEY.parse_euro(MONEY.decimal_text(c)), c, 'reads back the same');
});

test('roles: editors and administrators get the boxes, the buttons and the row to add; viewers, nobody and a folder open for reading the text', () => {
  const m = H.model(folder({ c1: file(TERM, [['2026', '1234.50', null, '0.00'], ['2026-Q2', null, '5.00', null]]) }));
  for (const who of ['a', 'e']) {
    const out = draw(m, { who });
    assert.deepEqual(inputs(out).slice(0, 3), ['forecast-2026=1234,50', 'plan-2026=', 'real-2026=0,00']);
    assert.match(out, /<input name="forecast-2026" value="1234,50" inputmode="decimal" aria-label="Forecast 2026" placeholder="0,00">/);
    assert.match(out, /<button type="submit">Save budget<\/button>/);
    assert.match(out, /<button type="submit">Save periods<\/button>/);
    assert.match(out, /<button type="submit" name="delete" value="2026-Q2" class="danger" aria-label="Delete 2026-Q2">Delete<\/button>/);
    assert.match(out, /<input name="p:2026-Q2:plan" value="5,00" inputmode="decimal" aria-label="Plan 2026-Q2">/);
    assert.match(out, /<button type="submit" name="mode" value="manual" class="active" aria-pressed="true"\s+title="Amounts typed by hand">Manual<\/button>/);
    assert.match(out, /<button type="submit" name="mode" value="annual" aria-pressed="false"\s+title="Spread the value of the contract over the years; December is paid in the next year">Annual<\/button>/);
    assert.match(out, /Typing an amount in the forecast or the plan of a year puts what is missing/);
  }
  for (const opts of [{ who: 'v' }, { who: '' }, { who: 'a', readOnly: true }, { who: 'e', readOnly: true }]) {
    const out = draw(m, opts);
    assert.deepEqual(inputs(out), [], JSON.stringify(opts));
    assert.doesNotMatch(out, /<button|data-form="budget-|Typing an amount/, JSON.stringify(opts));
    assert.match(out, /<p class="muted">Forecast distribution: Manual<\/p>/);
    assert.match(out, /<td class="num">1\.234,50\s€<\/td><td class="num"><\/td><td class="num">0,00\s€<\/td>/);
    assert.match(out, /<table class="data">\s*<thead><tr><th>Period<\/th>[\s\S]*<td>2026-Q2<\/td><td class="num"><\/td><td class="num">5,00\s€<\/td>/);
  }
  // nobody chosen in a folder without roles is an administrator (STO-0031)
  const open = H.model({ 'contracts/c1.toml': 'schema = 1\n' + file(TERM) });
  assert.match(draw(open, { who: '' }), /name="forecast-2026"/);
});

test('the question before replacing a distribution: only when a year of the table has a forecast, of the term or outside it', () => {
  const ask = (charges) => /data-form="budget-distribute" data-confirm="Replace the forecast the years already have\?"/.test(draw(H.model(folder({ c1: file(TERM, charges) }))));
  assert.equal(ask([]), false, 'nothing yet');
  assert.equal(ask([['2026', null, '5.00', '1.00']]), false, 'a plan and a real do not count');
  assert.equal(ask([['2026-Q2', '5.00', null, null]]), false, 'a period is not a year');
  assert.equal(ask([['2026', '0.00', null, null]]), true, 'a forecast of zero is a forecast');
  assert.equal(ask([['2030', '1.00', null, null]]), true, 'a year outside the term');
  assert.equal(C.REPLACE_FORECAST, 'Replace the forecast the years already have?');
});

test('the years: none without a term (or a backwards one), one for a day, every one of a long term, and those outside it that have an amount, flagged', () => {
  const rows = (fields, charges) => years(draw(H.model(folder({ c1: file(fields, charges) }))));
  assert.deepEqual(rows({ value: '1.00' }), []);
  assert.match(draw(H.model(folder({ c1: file({ value: '1.00' }) }))), /<p class="muted">The years follow the start and end of the contract; set them to get the years\.<\/p>/);
  assert.deepEqual(rows({ starts_on: '2026-05-01', ends_on: '2026-04-01' }), []);
  assert.deepEqual(rows({ starts_on: '2026-12-31', ends_on: '2026-12-31' }), [2026]);
  assert.deepEqual(rows({ starts_on: '2026-01-01', ends_on: '2037-06-30' }), [2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033, 2034, 2035, 2036, 2037]);
  assert.deepEqual(rows({ contract_date: '2026-11-15', ends_on: '2027-01-31' }), [2026, 2027], 'the contract date starts it');
  assert.deepEqual(rows({ starts_on: '2025-01-01', ends_on: '2025-12-31', real_starts_on: '2025-03-01', real_ends_on: '2026-02-28' }), [2025, 2026], 'the real dates win');
  const out = draw(H.model(folder({ c1: file(TERM, [['2024', '1.00', null, null], ['2030', null, null, '2.00']]) })));
  assert.deepEqual(years(out), [2024, 2026, 2027, 2030]);
  assert.match(out, /<td>2024 <span title="Outside the term of the contract" aria-label="Outside the term">⚠<\/span><\/td>/);
  assert.match(out, /<td>2030 <span title="Outside the term of the contract" aria-label="Outside the term">⚠<\/span><\/td>/);
  // without a term a year with an amount is listed, not flagged (nothing to be outside of)
  const bare = draw(H.model(folder({ c1: file({}, [['2026', '1.00', null, null]]) })));
  assert.deepEqual(years(bare), [2026]);
  assert.doesNotMatch(bare, /⚠/);
});

test('the totals, the deviation and what is missing: zero, negative and the largest amounts; no value, no "missing" row', () => {
  const out = draw(H.model(folder({ c1: file(Object.assign({}, TERM, { value: '0.00' }), [['2026', '999999999999.99', '5.00', '2.00'], ['2027', '0.00', '0.00', null]]) })));
  assert.match(out, /<td class="num">-3,00\s€<\/td>/, 'the deviation is real less plan');
  assert.match(out, /<tr><th>Total<\/th><th class="num">999\.999\.999\.999,99\s€<\/th><th class="num">5,00\s€<\/th><th class="num">2,00\s€<\/th><th><\/th><\/tr>/);
  assert.match(out, /<td>Missing to the value \(0,00\s€\)<\/td><td class="num">-999\.999\.999\.999,99\s€<\/td><td class="num">-5,00\s€<\/td>/);
  assert.match(out, /<input name="forecast-2027" value="0,00"/);
  const none = draw(H.model(folder({ c1: file({ starts_on: '2026-01-01', ends_on: '2026-12-31' }) })));
  assert.match(none, /<tr><th>Total<\/th><th class="num">0,00\s€<\/th>/);
  assert.doesNotMatch(none, /Missing to the value/);
});

test('periods: in the order of the periods, a key written another way in the file shown as written, ⚠ outside the term, hostile keys as text', () => {
  const HOSTILE = H.HOSTILE;
  const m = H.model(folder({ c1: file(TERM, [['2026-m4', '7.00', null, null], ['2026-Q2', null, '1.00', null], ['2025-Q4', null, '2.00', null],
    ['2026-M04-e', null, null, '3.00'], [HOSTILE, '1.00', null, null]]) }));
  const out = draw(m);
  assert.deepEqual([...out.matchAll(/<td>([^<]*?)(?: <span[^>]*>⚠<\/span>)?<\/td>\s*<td class="num"><input name="p:/g)].map((x) => x[1]),
    ['2025-Q4', '2026-Q2', '2026-m4', '2026-M04-e', H.ESCAPED]);
  assert.match(out, /<td>2025-Q4 <span title="Outside the term of the contract: spread over the whole period" aria-label="Outside the term">⚠<\/span><\/td>/);
  assert.ok(out.includes('<input name="p:' + H.ESCAPED + ':forecast" value="1,00"'));
  assert.ok(out.includes('<button type="submit" name="delete" value="' + H.ESCAPED + '" class="danger" aria-label="Delete ' + H.ESCAPED + '">'));
  assert.doesNotMatch(out, /<img/);
  assert.match(draw(m, { who: 'v' }), /<td>2025-Q4 ⚠<\/td>/);
});

test('saves: the original\'s notices, drawn again in place; a hostile key from the file can be deleted', async () => {
  const sh = await H.shell(folder({ c1: file(TERM, [[H.HOSTILE, '1.00', null, null]]) }), { who: 'e' });
  await C.detail.forms.budget(sh.make(HASH), { 'forecast-2026': '300' });
  await C.detail.forms['budget-periods'](sh.make(HASH), { delete: H.HOSTILE });
  await C.detail.forms['budget-distribute'](sh.make(HASH), { mode: 'annual' });
  await C.detail.forms['budget-distribute'](sh.make(HASH), { mode: 'manual' });
  await C.detail.forms['budget-periods'](sh.make(HASH), {});
  assert.deepEqual(sh.log.done, [['Saved the budget.', null], ['Saved the periods.', null], ['Spread the value over 2 years as forecast.', null],
    ['Forecast set to manual.', null], ['Nothing changed.', null]]);
  assert.deepEqual(sh.repo.model.contract.get('c1').charges.map((c) => [c.key, c.forecast]), [['2026', 50000], ['2027', 50000]]);
  assert.deepEqual(sh.log.messages, []);
});

test('a refusal is shown inside the area once, as the original\'s alert, and nothing is saved; the next drawing has no alert', async () => {
  const sh = await H.shell(folder({ c1: file(TERM) }), { who: 'e' });
  const before = sh.repo.model;
  await C.detail.forms.budget(sh.make(HASH), { 'forecast-2026': '300', 'plan-2026': '2000' });
  assert.deepEqual(sh.log.done, [[null, null]], 'drawn again, no notice');
  assert.deepEqual(sh.log.messages, [], 'not in the messages of the page');
  assert.equal(sh.repo.model, before, 'nothing written');
  const out = draw(sh.repo.model, { who: 'e' });
  assert.match(out, /<h2>Budgeting<\/h2>\s*<p class="msg error" role="alert">The plan of the other years is 1000\.00 above the value of the contract, so 2027 would need a negative plan\.<\/p>/);
  assert.doesNotMatch(draw(sh.repo.model, { who: 'e' }), /role="alert"/, 'shown once');
  // another record's page does not show it, nor the same page once the folder changed
  await C.detail.forms['budget-distribute'](sh.make(HASH), { mode: 'nope' });
  assert.doesNotMatch(String(C.detail.render(H.ctx(sh.repo.model, { who: 'e', hash: '#/contracts/c2' }))), /role="alert"/, 'not another page');
  assert.match(draw(sh.repo.model, { who: 'e' }), /role="alert">Unknown distribution\.<\/p>/, 'still there for its own page');
  await C.detail.forms['budget-periods'](sh.make(HASH), { new_key: '2026-Q2', new_plan: '1' });
  assert.doesNotMatch(draw(sh.repo.model, { who: 'e' }), /role="alert"/, 'a save that worked clears it');
  // hostile text in a refusal is text
  await C.detail.forms['budget-periods'](sh.make(HASH), { new_key: '<b>x</b>' });
  assert.match(draw(sh.repo.model, { who: 'e' }), /<p class="msg error" role="alert">&#39;&lt;b&gt;x&lt;\/b&gt;&#39; is not a period/);
});

test('refused before the area: a viewer, nobody, a contract that is gone, a failed write; the question declined sends nothing', async () => {
  for (const who of ['v', '']) {
    const sh = await H.shell(folder({ c1: file(TERM) }), { who });
    for (const [form, values] of [['budget', { 'forecast-2026': '1' }], ['budget-periods', { new_key: '2026-Q1', new_plan: '1' }], ['budget-distribute', { mode: 'monthly' }]]) {
      await C.detail.forms[form](sh.make(HASH), values);
    }
    assert.deepEqual(sh.log.done, [], who);
    assert.deepEqual(sh.log.messages.map((d) => d.text), Array(3).fill('Only an editor or an administrator can do this.'), who);
    assert.deepEqual(sh.repo.model.contract.get('c1').charges, []);
    assert.doesNotMatch(draw(sh.repo.model, { who }), /role="alert"/);
  }
  const gone = await H.shell(folder({ c1: file(TERM) }), { who: 'e' });
  await C.detail.forms.budget(gone.make('#/contracts/c9'), { 'forecast-2026': '1' });
  assert.match(gone.log.messages[0].text, /no longer exists/);
  const storage = new MemoryStorage(folder({ c1: file(TERM) }));
  storage.write = async () => { throw new Error('disk full'); };
  const full = await H.shell(null, { who: 'e', storage });
  await C.detail.forms.budget(full.make(HASH), { 'forecast-2026': '1' });
  await C.detail.forms['budget-distribute'](full.make(HASH), { mode: 'monthly' });
  assert.deepEqual(full.log.done, []);
  assert.equal(full.log.messages.length, 2);
  assert.match(full.log.messages[0].text, /disk full/);
  assert.deepEqual(full.repo.model.contract.get('c1').charges, []);
  assert.equal(full.repo.model.contract.get('c1').forecast_dist, 'manual');
  // a declined question never reaches the page (main.js returns before the form's action): the form carries it
  assert.match(draw(H.model(folder({ c1: file(TERM, [['2026', '1.00', null, null]]) }))), /data-confirm=/);
});

test('every box and button the area draws is one the saves read, and the forms are actions of the detail page', () => {
  assert.deepEqual(Object.keys(C.detail.forms).filter((k) => /^budget/.test(k)).sort(), ['budget', 'budget-distribute', 'budget-periods']);
  const out = draw(H.model(folder({ c1: file(TERM, [['2026-Q2', null, '5.00', null]]) })));
  const names = [...out.matchAll(/<(?:input|button)[^>]* name="([^"]*)"/g)].map((x) => x[1]);
  for (const n of names) assert.match(n, /^(forecast|plan|real)-\d{4}$|^p:2026-Q2:(forecast|plan|real)$|^new_(key|forecast|plan|real)$|^mode$|^delete$/, n);
  assert.match(out, /<form method="post" data-form="budget">/);
  assert.match(out, /<form method="post" data-form="budget-periods">/);
  assert.doesNotMatch(out, /\son[a-z]+=|style=/, 'no inline handler or style');
});
