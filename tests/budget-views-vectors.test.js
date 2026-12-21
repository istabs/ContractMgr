// The budgeting area of a contract against the original's pages, step by step (tests/vectors/budget-views.json,
// written by tools/oracle/view_cases.py): each sequence starts from the same contract; each step is posted from the
// area as this page draws it (every box of the form, with what the person typed) and must post what the original's
// page posted; then the message, the area (as tokens: forms, cells, boxes with their values, buttons, text) and the
// charges stored must be those of the original. Hand-made posts are sent as given; a viewer's post is refused.
// @relation(CTR-0014, scope=file)
// @relation(CTR-0015, scope=file)
// @relation(CTR-0016, scope=file)
// @relation(CTR-0034, scope=file)
// @relation(STO-0017, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./m6a-helpers.js');
const U = require('../app/js/util.js');
const W = require('../app/js/ui/who.js');
const C = require('../app/js/ui/pages/contracts.js');

const v = JSON.parse(fs.readFileSync(path.join(__dirname, 'vectors', 'budget-views.json'), 'utf8'));
const HASH = '#/contracts/c1';
const FORMS = { budget: 'budget', 'budget-periods': 'periods', 'budget-distribute': 'distribute' };
const HANDLERS = { budget: 'budget', periods: 'budget-periods', distribute: 'budget-distribute' };

// the area as tools/oracle/view_cases.py's Area reads the original's: tokens, the boxes of each form, the message
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: '\u00a0' };
const decode = (s) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e) => ENTITIES[e]);
const words = (s) => s.split(/\s+/).filter(Boolean).join(' ');
function area(html) {
  const start = html.indexOf('<section id="budget"');
  assert.ok(start >= 0, 'the area is drawn');
  const out = { tokens: [], inputs: {}, message: null };
  let form = null, msg = null;
  const re = /<(\/?)([a-zA-Z0-9]+)((?:\s+[^\s=>]+(?:="[^"]*")?)*)\s*>|([^<]+)/g;
  re.lastIndex = start;
  let m, depth = 0;
  while ((m = re.exec(html))) {
    if (m[4] !== undefined) {
      if (!depth) continue;
      const t = words(decode(m[4]));
      if (!t) continue;
      if (msg) out.message[1] = (out.message[1] + ' ' + t).trim(); else out.tokens.push(t);
      continue;
    }
    const close = m[1] === '/', tag = m[2].toLowerCase(), a = {};
    for (const x of m[3].matchAll(/([^\s=]+)(?:="([^"]*)")?/g)) a[x[1]] = x[2] === undefined ? '' : decode(x[2]);
    if (tag === 'section') {
      depth += close ? -1 : 1;
      if (!depth) break;
      continue;
    }
    if (close) {
      if (tag === 'tr') out.tokens.push('/tr');
      else if (tag === 'form') { out.tokens.push('/form'); form = null; } else if (tag === 'p' && msg) msg = null;
      continue;
    }
    if (tag === 'form') {
      form = FORMS[a['data-form']];
      out.inputs[form] = out.inputs[form] || {};
      out.tokens.push('form ' + form + ('data-confirm' in a ? ' confirm' : ''));
    } else if (tag === 'p' && (a.class || '').split(' ').includes('msg')) {
      msg = a.class.split(' ').filter((c) => c !== 'msg')[0];
      out.message = [msg, ''];
    } else if (tag === 'td' || tag === 'th') out.tokens.push('|');
    else if (tag === 'input') {
      out.tokens.push('input ' + (a.name || '') + '=' + (a.value || ''));
      if (form) out.inputs[form][a.name || ''] = a.value || '';
    } else if (tag === 'button') out.tokens.push('button ' + (a.name ? a.name + '=' + (a.value || '') : '') + (a['aria-pressed'] === 'true' ? ' pressed' : ''));
  }
  return out;
}

// the contract of a sequence as a file of the folder
function contractFile(spec) {
  const lines = ['number = "V"'];
  if (spec.value !== undefined && spec.value !== null) lines.push('value = "' + spec.value + '"');
  for (const k of ['contract_date', 'starts_on', 'ends_on', 'real_starts_on', 'real_ends_on']) if (spec[k]) lines.push(k + ' = ' + spec[k]);
  if (spec.forecast_dist) lines.push('forecast_dist = "' + spec.forecast_dist + '"');
  for (const [key, f, p, r] of spec.charges || []) {
    lines.push('', '[[charges]]', 'key = "' + key + '"');
    if (f !== null) lines.push('forecast = "' + f + '"');
    if (p !== null) lines.push('plan = "' + p + '"');
    if (r !== null) lines.push('real = "' + r + '"');
  }
  return lines.join('\n') + '\n';
}
const stored = (m) => m.contract.get('c1').charges.map((c) => [c.key, ...['forecast', 'plan', 'real'].map((f) => (c[f] === null ? null : U.moneyText(c[f])))])
  .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

for (const seq of v.cases.sequence) {
  const name = seq.args[0], spec = v.constants.sequences[name], steps = seq.result;
  test('the budgeting area as the original\'s, step by step: ' + name, async () => {
    const sh = await H.shell(H.folder({ contracts: { c1: contractFile(spec.contract) } }), { who: 'e' });
    const as = (who) => {
      const ctx = sh.make(HASH);
      if (who === 'viewer') { ctx.actor = W.actor(sh.repo.model, 'v'); ctx.can = W.permissions(ctx.actor, false); }
      return ctx;
    };
    const draw = (who) => area(String(C.detail.render(as(who))));
    let shown = draw();
    assert.deepEqual(shown.tokens, steps[0].area, 'the area before any step');
    for (let i = 0; i < spec.steps.length; i++) {
      const step = spec.steps[i], want = steps[i + 1], where = name + ' step ' + (i + 1) + ' ' + JSON.stringify(step);
      if (step.view) {
        assert.deepEqual(draw('viewer').tokens, want.area, where);
        continue;
      }
      let values;
      if (step.raw) values = Object.assign({}, step.raw);
      else if (step.form === 'distribute') values = { mode: step.press };
      else {
        values = Object.assign({}, shown.inputs[step.form] || {}, step.type);
        if (step.press) values.delete = step.press;
      }
      assert.deepEqual(values, want.posted, where + ': what the page posts');
      const done = sh.log.done.length, refused = sh.log.messages.length;
      await C.detail.forms[HANDLERS[step.form]](as(step.role), values);
      shown = draw();
      if (want.status === 403) {
        assert.equal(sh.log.done.length, done, where);
        assert.equal(sh.log.messages.length, refused + 1, where);
        assert.equal(sh.log.messages[refused].text, 'Only an editor or an administrator can do this.', where);
      } else {
        assert.equal(want.status, 200);
        assert.equal(sh.log.messages.length, refused, where + ': ' + JSON.stringify(sh.log.messages.slice(refused)));
        assert.equal(sh.log.done.length, done + 1, where);
        const notice = sh.log.done[done][0];
        if (want.message[0] === 'success') {
          assert.equal(notice, want.message[1], where);
          assert.equal(shown.message, null, where);
        } else {
          assert.equal(notice, null, where);
          assert.deepEqual(shown.message, want.message, where);
          shown = draw(); // the refusal is shown once
          assert.equal(shown.message, null, where);
        }
        assert.deepEqual(shown.tokens, want.area, where + ': the area');
      }
      assert.deepEqual(stored(sh.repo.model), want.charges, where + ': the charges');
      assert.equal(sh.repo.model.contract.get('c1').forecast_dist, want.forecast_dist, where);
    }
  });
}

test('the vectors hold every kind of step the UAT section walks', () => {
  const kinds = new Set();
  for (const s of Object.values(v.constants.sequences)) for (const st of s.steps) kinds.add(st.view ? 'view' : (st.role || 'editor') + ' ' + st.form + (st.raw ? ' raw' : st.press ? ' press' : ''));
  for (const k of ['editor budget', 'editor budget raw', 'editor periods', 'editor periods press', 'editor periods raw', 'editor distribute press',
    'editor distribute raw', 'viewer budget raw', 'viewer periods raw', 'viewer distribute press', 'view']) assert.ok(kinds.has(k), k);
  assert.ok(v.cases.sequence.length >= 10);
});
