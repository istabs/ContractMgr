// The questions of ui/dialog.js over a stand-in of the document whose <dialog> never sends its `close` event (Chrome
// sends it with the next frame, which a tab that is not painted never draws: M9, uat-b S1): the answer is the button
// pressed or Escape (`cancel`), given at once; `close` alone (the dialog closed some other way) is no answer.
// @relation(UI-0022, scope=file)
// @relation(STO-0006, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function world() {
  const listeners = {}, removed = [], focused = [];
  const buttons = [];
  const dlg = {
    open: false, className: '', attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    showModal() { this.open = true; },
    close() { this.open = false; /* the close event would come with the next frame: never, here */ },
    remove() { removed.push(this); },
    querySelector(q) { return q === 'button.default' ? buttons.find((b) => /default/.test(b.cls || '')) || null : buttons[0] || null; },
    set innerHTML(text) {
      this.html = text;
      buttons.length = 0;
      for (const m of text.matchAll(/<button type="button" data-i="(\d+)"(?: class="([^"]*)")?>/g)) {
        buttons.push({ i: m[1], cls: m[2], getAttribute: () => m[1], closest: function () { return this; }, focus() { focused.push(this); } });
      }
    }
  };
  const back = { focus() { focused.push('back'); } };
  const document = { activeElement: back, createElement: () => dlg, contains: () => true, body: { appendChild() {} } };
  const fire = (type, ev = {}) => (listeners[type] || []).forEach((fn) => fn(Object.assign({ preventDefault() { ev.prevented = true; } }, ev)));
  const root = { document, CM: { html: require('../app/js/ui/html.js') } };
  root.self = root;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../app/js/ui/dialog.js'), 'utf8'), root);
  return { CM: root.CM, dlg, buttons, fire, removed, focused };
}
const settled = (p) => Promise.race([p.then((v) => ({ v })), new Promise((r) => setTimeout(() => r('pending'), 20))]);

test('dialog: the button pressed answers at once, without waiting for the close event', async () => {
  for (const [label, expected] of [['OK', true], ['Cancel', false]]) {
    const w = world();
    const answer = w.CM.dialog.confirm('Delete this record?', { danger: true });
    assert.equal(w.dlg.open, true);
    const b = w.buttons.find((x) => (label === 'OK' ? x.i === '1' : x.i === '0'));
    w.fire('click', { target: b });
    assert.deepEqual(await settled(answer), { v: expected }, label);
    assert.equal(w.dlg.open, false, 'closed');
    assert.equal(w.removed.length, 1, 'removed once');
    assert.ok(w.focused.includes('back'), 'the focus goes back');
    w.fire('close'); // the late close event changes nothing
    assert.equal(w.removed.length, 1);
  }
});

test('dialog: Escape (cancel) answers null at once; a click beside the buttons is no answer', async () => {
  const w = world();
  const answer = w.CM.dialog.conflict('settings.toml was changed outside the application.');
  w.fire('click', { target: { closest: () => null } });
  assert.equal(await settled(answer), 'pending');
  w.fire('cancel');
  assert.deepEqual(await settled(answer), { v: null });
  assert.equal(w.dlg.open, false);
  const w2 = world();
  const reload = w2.CM.dialog.conflict('x');
  w2.fire('click', { target: w2.buttons[2] });
  assert.deepEqual(await settled(reload), { v: 'reload' });
});

test('dialog: closed some other way (the close event alone) it answers null', async () => {
  const w = world();
  const answer = w.CM.dialog.ask('?', [{ label: 'A', value: 'a' }]);
  w.dlg.open = false;
  w.fire('close');
  assert.deepEqual(await settled(answer), { v: null });
});

// F7 of the M9 audit: Escape on a question is "no", never "yes"; the focus starts on the default button (OK), so that
// Enter answers it.
// @relation(UI-0022, scope=function)
test('dialog: confirm answers false to Escape; the focus starts on OK', async () => {
  const w = world();
  const answer = w.CM.dialog.confirm('<b>Delete</b> this record?', { danger: true });
  const ok = w.buttons.find((b) => b.i === '1');
  assert.match(ok.cls, /\bdanger\b/);
  assert.deepEqual(w.focused, [ok], 'the default button has the focus');
  w.fire('cancel');
  assert.deepEqual(await settled(answer), { v: false });
  const w2 = world();
  const yes = w2.CM.dialog.confirm('?');
  w2.fire('click', { target: w2.buttons.find((b) => b.i === '1') });
  assert.deepEqual(await settled(yes), { v: true });
});

// @relation(STO-0044, scope=function)
test('dialog: a conflict that can\'t be overwritten offers Cancel and Reload only; otherwise the three', async () => {
  for (const [overwrite, answers] of [[false, [null, 'reload']], [true, [null, 'overwrite', 'reload']], [undefined, [null, 'overwrite', 'reload']]]) {
    for (let i = 0; i < answers.length; i++) {
      const w = world();
      const answer = w.CM.dialog.conflict('people.toml was changed', overwrite);
      assert.equal(w.buttons.length, answers.length);
      assert.equal(/Overwrite/.test(w.dlg.html), overwrite !== false);
      w.fire('click', { target: w.buttons[i] });
      assert.deepEqual(await settled(answer), { v: answers[i] });
    }
  }
});

// @relation(STO-0047, scope=function)
test('dialog: close() ends the question that is open without an answer; with none open, or one already answered, nothing', async () => {
  const w = world();
  w.CM.dialog.close();
  const answer = w.CM.dialog.conflict('people.toml was changed');
  w.CM.dialog.close();
  assert.deepEqual(await settled(answer), { v: null });
  assert.equal(w.removed.length, 1);
  assert.deepEqual(w.focused.at(-1), 'back');
  w.CM.dialog.close();
  assert.equal(w.removed.length, 1);
  const next = w.CM.dialog.confirm('?');
  assert.equal(await settled(next), 'pending', 'closing one does not answer the next');
});
