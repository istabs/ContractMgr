// Editing a tender's plan and replanning it, against the original's pages step by step (tests/vectors/plan-views.json,
// written by tools/oracle/view_cases.py): each sequence starts from the same tender on the same day; a dropped bar is
// sent with the plan's base as this page draws it and must send what the original's page sent; Apply sends the boxes of
// the review this page showed; then the review (as tokens), the message, the Workflow section as the editor sees it
// (tokens: every element with the attributes that change what is shown, every text) and the phases stored must be
// the original's. A change made by someone else is a new text of the tender's file written outside the application.
// Where the original fails (an OverflowError: a due date past the year 9999, an axis past it) the step is refused
// with the reason and nothing changes, and the page is drawn.
// @relation(TND-0007, scope=file)
// @relation(TND-0015, scope=file)
// @relation(TND-0016, scope=file)
// @relation(TND-0017, scope=file)
// @relation(TND-0018, scope=file)
// @relation(TND-0028, scope=file)
// @relation(STO-0017, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./m6a-helpers.js');
const IO = require('../app/js/toml-io.js');
const WHO = require('../app/js/ui/who.js');
const TP = require('../app/js/ui/pages/tenders.js');
const WF = require('../app/js/domain/workflow.js');

const v = JSON.parse(fs.readFileSync(path.join(__dirname, 'vectors', 'plan-views.json'), 'utf8'));
const HASH = '#/tenders/t1';
const KEYS = Object.keys(WF.PHASES);

// the section or the review as tools/oracle/view_cases.py's Workflow reads the original's
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: '\u00a0' };
const decode = (s) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e) => ENTITIES[e]);
const words = (s) => s.split(/\s+/).filter(Boolean).join(' ');
const SKIP = new Set(['href', 'action', 'method', 'data-preview-url', 'data-form']);
function tokens(html, whole) {
  const start = whole ? 0 : html.indexOf('<h2>Workflow</h2>');
  assert.ok(start >= 0, 'the Workflow section is drawn');
  const end = whole ? html.length : html.indexOf('</details>', start) + '</details>'.length;
  const out = { tokens: [], inputs: {}, message: null };
  let msg = false;
  const re = /<(\/?)([a-zA-Z0-9]+)((?:\s+[^\s=>]+(?:="[^"]*")?)*)\s*>|([^<]+)/g;
  const part = html.slice(start, end);
  let m;
  while ((m = re.exec(part))) {
    if (m[4] !== undefined) {
      const t = words(decode(m[4]));
      if (!t) continue;
      if (msg) out.message[1] = (out.message[1] + ' ' + t).trim();
      out.tokens.push(t);
      continue;
    }
    const tag = m[2].toLowerCase();
    if (m[1] === '/') {
      if (tag === 'p') msg = false;
      out.tokens.push('/' + tag);
      continue;
    }
    const a = [];
    for (const x of m[3].matchAll(/([^\s=]+)(?:="([^"]*)")?/g)) a.push([x[1].toLowerCase(), x[2] === undefined ? '' : decode(x[2])]);
    const at = Object.fromEntries(a);
    if (tag === 'p' && (at.class || '').split(' ').includes('msg')) { msg = true; out.message = [at.class.split(' ').filter((c) => c !== 'msg')[0], '']; }
    if (tag === 'input' && at.type === 'hidden') out.inputs[at.name || ''] = at.value || '';
    const kept = a.filter(([k]) => !SKIP.has(k) && !k.startsWith('hx-')).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
    out.tokens.push(tag + kept.map(([k, val]) => ' ' + k + '=' + val).join(''));
  }
  return out;
}
const baseOf = (shown) => { const t = shown.tokens.find((x) => x.startsWith('div ') && x.includes(' data-base=')); return t ? t.split(' data-base=')[1].split(' data-days=')[0] : ''; };

// the tender of a sequence as a file of the folder, and its procedure type
function folderOf(seq) {
  const lines = ['aka = ' + H.toml('Plan ' + seq.name), 'state = ' + H.toml(seq.state || 'go')];
  if (seq.type) lines.push('tender_type = "y1"');
  lines.push('', '[phases]');
  for (const [k, [due, real]] of Object.entries(seq.phases)) {
    const f = [due ? 'due_on = ' + due : '', real ? 'real_on = ' + real : ''].filter(Boolean);
    if (f.length) lines.push(k + ' = { ' + f.join(', ') + ' }');
  }
  return H.folder({ types: seq.type ? [{ id: 'y1', code: seq.type.code, phase_offsets: seq.type.offsets }] : [], tenders: { t1: lines.join('\n') + '\n' } });
}
const stored = (m) => { const t = m.tender.get('t1'); return KEYS.map((k) => [k, (t.phases[k] || {}).due_on || null, (t.phases[k] || {}).real_on || null]); };

// someone else changes the tender: its file written again outside the application, the page not drawn again
async function elsewhere(sh, change) {
  const t = sh.repo.model.tender.get('t1'), data = Object.assign({}, t);
  delete data.id;
  if (change.phase) {
    const [key, due, real] = change.phase;
    data.phases = Object.assign({}, t.phases, { [key]: { due_on: due, real_on: real } });
  } else data.aka = change.aka;
  await sh.repo.storage.write('tenders/t1.toml', IO.serialize('tender', data));
}

for (const c of v.cases.sequence) {
  const name = c.args[0], spec = Object.assign({ name }, v.constants.sequences[name]), steps = c.result;
  test('editing the plan as the original, step by step: ' + name, async () => {
    const sh = await H.shell(folderOf(spec), { who: 'e', today: spec.today });
    const as = (who) => {
      const ctx = sh.make(HASH);
      if (who === 'viewer') { ctx.actor = WHO.actor(sh.repo.model, 'v'); ctx.can = WHO.permissions(ctx.actor, false); }
      return ctx;
    };
    const draw = (who) => String(TP.detail.render(as(who)));
    const check = (want, where) => {
      const out = draw();
      if (want.page === 200) assert.deepEqual(tokens(out).tokens, want.workflow, where + ': the Workflow section');
      else { // the original can't draw this page (its axis passes the year 9999): this one draws it
        assert.match(out, /<div class="gw">/, where);
        assert.doesNotMatch(out, /NaN|Infinity|undefined/, where);
      }
      if (want.phases) assert.deepEqual(stored(sh.repo.model), want.phases, where + ': the phases');
      return tokens(out);
    };
    let shown = check(steps[0], name + ' before any step'), review = null;
    for (let i = 0; i < spec.steps.length; i++) {
      const step = spec.steps[i], want = steps[i + 1], where = name + ' step ' + (i + 1) + ' ' + JSON.stringify(step);
      if (step.view) {
        assert.deepEqual(tokens(draw('viewer')).tokens, want.workflow, where);
        continue;
      }
      if (step.elsewhere) {
        await elsewhere(sh, step.elsewhere);
        continue; // the page is drawn again by the step that follows
      }
      let kind, values;
      if (step.preview) [kind, values] = ['preview', { mode: step.preview[0], phase: step.preview[1], end: step.preview[2], base: baseOf(shown) }];
      else if (step.apply) [kind, values] = ['apply', Object.assign({}, review ? review.inputs : {})];
      else if (step.replan) [kind, values] = ['replan', {}];
      else [kind, values] = [step.raw, Object.assign({}, step.data)];
      assert.deepEqual(values, want.posted, where + ': what the page sends');
      const ctx = as(step.role), done = sh.log.done.length, said = sh.log.messages.length;
      if (kind === 'preview') {
        review = tokens(String(TP.detail.actions['plan-preview'](ctx, null, values)), true);
        if (want.status === 200) {
          assert.deepEqual(review.tokens, want.review, where + ': the review');
          assert.deepEqual(review.inputs, want.inputs, where + ': its boxes');
        } else if (want.status === 403) assert.deepEqual(review.message, ['error', 'Only an editor or an administrator can do this.'], where);
        else {
          assert.equal(want.error, 'OverflowError', where);
          assert.equal(review.message[0], 'error', where);
          assert.match(review.message[1], /^The due date of .+ would be after the year 9999\.$/, where);
        }
      } else {
        await TP.detail.forms[kind === 'apply' ? 'plan-apply' : 'replan'](ctx, values, null);
        const got = sh.log.done.length > done && sh.log.done[done][0] ? ['success', sh.log.done[done][0]] : sh.log.messages.length > said ? ['error', sh.log.messages[said].text] : null;
        if (want.status === 403) assert.deepEqual(got, ['error', 'Only an editor or an administrator can do this.'], where);
        else if (want.status === 500) {
          assert.equal(want.error, 'OverflowError', where);
          assert.equal(got[0], 'error', where);
          assert.match(got[1], /would be after the year 9999\.$/, where);
        } else if (want.page !== 200) { // the original's page with the message failed to draw: what it saved is compared
          assert.equal(got[0], 'success', where);
        } else {
          assert.deepEqual(got, want.message, where + ': the message');
          if (kind === 'apply' && got[0] === 'success') assert.equal(sh.log.done[done][1], HASH, where + ': the tender\'s page');
        }
      }
      shown = check(want, where);
    }
  });
}

test('the vectors hold every kind of step the UAT section walks', () => {
  const kinds = new Set();
  for (const s of Object.values(v.constants.sequences)) {
    for (const st of s.steps) {
      kinds.add(st.view ? 'view' : st.elsewhere ? 'elsewhere' : (st.role || 'editor') + ' ' + (st.preview ? 'preview ' + st.preview[0] : st.apply ? 'apply' : st.replan ? 'replan' : 'raw ' + st.raw));
    }
  }
  for (const k of ['editor preview push', 'editor preview squeeze', 'editor apply', 'editor replan', 'editor raw preview', 'editor raw apply', 'elsewhere',
    'viewer preview push', 'viewer raw apply', 'viewer replan', 'view']) assert.ok(kinds.has(k), k);
  const errors = v.cases.sequence.flatMap((c) => c.result.map((r) => r.error).filter(Boolean));
  assert.ok(errors.includes('OverflowError'), 'a step where the original fails');
  assert.ok(v.cases.sequence.length >= 20);
});
