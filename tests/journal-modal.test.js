// The Log window of a journal (journal.js, the "+" of a detail) over a stand-in of the document: it opens inside the
// detail that asked for it with the focus in the description, and Cancel or Escape close it, saving nothing; a click
// elsewhere in it keeps it open; a person who can't edit gets no window. What a real <dialog> does with the keyboard
// (focus kept inside) is walked by WEB-CTR-016 and WEB-JRN-001.
// @relation(CTR-0021, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const J = require('../app/js/ui/pages/journal.js');

function world() {
  const focused = [];
  let dialog = null;
  const makeDialog = () => {
    const listeners = {};
    return {
      open: false, removed: false, attrs: {},
      addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
      fire: (t, ev) => { const e = Object.assign({ prevented: false, preventDefault() { e.prevented = true; } }, ev); (listeners[t] || []).forEach((fn) => fn(e)); return e; },
      showModal() { this.open = true; }, close() { this.open = false; }, remove() { this.removed = true; },
      setAttribute(k, v) { this.attrs[k] = v; },
      querySelector: (q) => (q === '#id_description' ? { id: 'id_description', focus() { focused.push('id_description'); } } : null)
    };
  };
  globalThis.document = {
    createElement: () => ({
      set innerHTML(t) { this.markup = t; dialog = /data-journal-modal/.test(t) ? makeDialog() : null; },
      querySelector: (q) => (q === '[data-journal-modal]' ? dialog : null)
    })
  };
  const appended = [];
  const host = { appendChild: (d) => appended.push(d) };
  const button = { closest: (q) => (q === '#detail-body' ? host : null) };
  return { host, button, appended, focused, current: () => dialog };
}

const m = H.model(H.folder({ contracts: { c1: 'number = "1/2025"\naka = "Um"\n' } }));
const log = J.detailActions['journal-log'];

test('the "+" opens the Log window in the detail, with the focus in the description', () => {
  const w = world();
  const went = [];
  log(H.ctx(m, { hash: '#/contracts/c1', who: 'e', go: (h) => went.push(h) }), w.button);
  assert.equal(w.appended.length, 1);
  assert.equal(w.appended[0], w.current());
  assert.equal(w.current().open, true);
  assert.deepEqual(w.focused, ['id_description']);
  assert.deepEqual(went, []);
});

test('Cancel and Escape close the Log window and save nothing; a click elsewhere keeps it', async () => {
  for (const how of ['cancel-button', 'escape']) {
    const w = world();
    const ctx = H.ctx(m, { hash: '#/contracts/c1', who: 'e' });
    const ran = [];
    ctx.run = (fn) => { ran.push(fn); return Promise.resolve(true); };
    log(ctx, w.button);
    const d = w.current();
    d.fire('click', { target: { closest: () => null } });
    assert.equal(d.open, true, 'a click on the form itself keeps it open');
    assert.equal(d.removed, false);
    if (how === 'escape') assert.equal(d.fire('cancel').prevented, true, 'the browser does not close it alone');
    else d.fire('click', { target: { closest: (q) => (q === '[data-journal-cancel]' ? {} : null) } });
    assert.equal(d.open, false, how);
    assert.equal(d.removed, true, how);
    assert.deepEqual(ran, [], 'nothing saved: ' + how);
  }
});

test('a viewer, nobody or a folder open for reading get no window', () => {
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'e', readOnly: true }]) {
    const w = world();
    log(H.ctx(m, Object.assign({ hash: '#/contracts/c1' }, opts)), w.button);
    assert.equal(w.appended.length, 0, JSON.stringify(opts));
  }
});
