// The notes editor's paste and drop (ui/pages/notes-editor.js) over a stand-in of the document: HTML from outside
// enters the editor only as the sanitiser leaves it (no script, no handler, no style, no foreign picture), plain text
// as text, and nothing is taken over outside the editor. The sanitiser itself is tested in domain-m3b-borders and
// richtext-core; pictures pasted or dropped, the caret placed where they are dropped and the browser's own editing are
// walked by WEB-JRN-005 and WEB-JRN-006.
// @relation(JRN-0010, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = fs.readFileSync(path.join(__dirname, '../app/js/ui/pages/notes-editor.js'), 'utf8');
const J = require('../app/js/ui/pages/journal.js');
const RT = require('../app/js/domain/richtext.js');

function editor() {
  const listeners = {}, commands = [], shown = [];
  const inside = { id: 'inside' }, outside = { id: 'outside' };
  const box = { contains: (t) => t === inside || t === box, focus() { commands.push(['focus']); }, dispatchEvent() {} };
  const doc = {
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
    querySelector: (q) => (q === '[data-rt-editor]' ? box : null),
    getElementById: () => ({ id: 'view' }),
    execCommand: (cmd, ui, value) => { commands.push([cmd, value]); return true; },
    createElement: () => ({})
  };
  const g = {
    document: doc,
    CM: { richtext: RT, parts: { journal: { folderPictures: J.folderPictures } }, pictures: { show: (v) => shown.push(v) }, shell: { storage: {} } },
    RichTextCore: {}, JournalLinkCore: {}, setTimeout, clearTimeout, getSelection: () => ({ removeAllRanges() {}, addRange() {} })
  };
  g.self = g;
  vm.runInNewContext(SRC, g);
  const fire = (type, ev) => {
    const e = Object.assign({ defaultPrevented: false, preventDefault() { e.defaultPrevented = true; } }, ev);
    (listeners[type] || []).forEach((fn) => fn(e));
    return e;
  };
  const clip = (data, files) => ({ files: files || [], types: Object.keys(data), getData: (t) => data[t] || '' });
  return { fire, commands, shown, inside, outside, clip };
}

const HOSTILE = '<p onclick="alert(1)" style="color:red">Olá <b>forte</b><script>alert(2)</script>'
  + '<img src="https://evil.example/x.png" onerror="alert(3)"><a href="javascript:alert(4)">ligação</a></p><style>p{}</style>';

test('pasted HTML is cleaned before it enters the editor', () => {
  const w = editor();
  const e = w.fire('paste', { target: w.inside, clipboardData: w.clip({ 'text/html': HOSTILE, 'text/plain': 'Olá forte' }) });
  assert.equal(e.defaultPrevented, true, 'the browser does not paste it itself');
  const inserted = w.commands.filter((c) => c[0] === 'insertHTML');
  assert.equal(inserted.length, 1);
  const html = inserted[0][1];
  assert.equal(html, J.folderPictures(RT.clean(HOSTILE)));
  assert.equal(html, "<p>Olá <strong>forte</strong>ligação</p>");
  assert.doesNotMatch(html, /script|onclick|onerror|style|evil\.example|javascript:/i);
  assert.equal(w.shown.length, 1, 'the pictures of the folder are shown');
});

test('pasted plain text is inserted as text; a paste outside the editor, or with nothing in it, is left to the browser', () => {
  const w = editor();
  const e = w.fire('paste', { target: w.inside, clipboardData: w.clip({ 'text/plain': '<b>not markup</b>' }) });
  assert.equal(e.defaultPrevented, true);
  assert.deepEqual(w.commands, [['insertText', '<b>not markup</b>']]);
  const out = w.fire('paste', { target: w.outside, clipboardData: w.clip({ 'text/html': HOSTILE }) });
  assert.equal(out.defaultPrevented, false);
  const empty = w.fire('paste', { target: w.inside, clipboardData: w.clip({}) });
  assert.equal(empty.defaultPrevented, false);
  assert.equal(w.commands.length, 1);
});

test('dropped HTML is cleaned before it enters the editor; a drop outside it is left alone', () => {
  const w = editor();
  const e = w.fire('drop', { target: w.inside, clientX: 1, clientY: 1, dataTransfer: w.clip({ 'text/html': HOSTILE }) });
  assert.equal(e.defaultPrevented, true);
  const inserted = w.commands.filter((c) => c[0] === 'insertHTML');
  assert.equal(inserted.length, 1);
  assert.doesNotMatch(inserted[0][1], /script|onclick|onerror|style|evil\.example|javascript:/i);
  const out = w.fire('drop', { target: w.outside, dataTransfer: w.clip({ 'text/html': HOSTILE }) });
  assert.equal(out.defaultPrevented, false);
  assert.equal(w.commands.filter((c) => c[0] === 'insertHTML').length, 1);
});
