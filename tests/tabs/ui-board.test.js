// The board drawn in Node and what each arrow and drop writes: none, one, many, a long column; each role; hostile text.
// @relation(BRD-0001, scope=file)
// @relation(BRD-0002, scope=file)
// @relation(BRD-0004, scope=file)
// @relation(BRD-0005, scope=file)
// @relation(UI-0036, scope=file)
// @relation(SEC-0004, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const board = require('../../app/js/ui/pages/board.js');
const DRAG = require('../../app/js/ui/drag.js');
const { pages, clean, HOSTILE } = require('./pages.js');

const open = (tasks, files) => pages({ board }, files, tasks);
const at = (n, more) => 'position = ' + n + '\n' + (more || '');
const column = (html, status) => new RegExp('data-drop="' + status + '"[\\s\\S]*?</section>').exec(html)[0];
const ids = (html, status) => (column(html, status).match(/id="card-[^"]+/g) || []).map((x) => x.slice(9));

// An element as the shell gives it, with a document that keeps the focus.
function pressed(attrs, active) {
  const focused = [];
  const doc = { body: {}, getElementById: (id) => ({ focus: () => focused.push(id) }) };
  doc.activeElement = active === undefined ? doc.body : active;
  return { more: { ownerDocument: doc }, attrs, focused };
}

const FOUR = { a: at(1024), b: at(2048), c: at(3072), d: at(1024, 'status = "waiting"\n') };

test('none, and then a column for each status in its order; archived ones are not there', async () => {
  const none = await open({});
  const html = none.open('#/board').html;
  assert.equal((html.match(/No tasks</g) || []).length, 4);
  for (const s of ['To do', 'Doing', 'Waiting', 'Done']) assert.match(html, new RegExp('>' + s + ' <span class="badge">0<'));
  const p = await open(Object.assign({ e: at(1, 'archived = true\n'), f: '' }, FOUR));
  const out = p.open('#/board').html;
  assert.deepEqual([ids(out, 'todo'), ids(out, 'doing'), ids(out, 'waiting')], [['a', 'b', 'c', 'f'], [], ['d']]);
});

test('the filters of the address', async () => {
  const p = await open({ a: 'list = "1"\n', b: 'assignee = "2"\n', c: 'tags = ["x"]\n' });
  assert.deepEqual(ids(p.open('#/board?list=1').html, 'todo'), ['a']);
  assert.deepEqual(ids(p.open('#/board?assignee=2').html, 'todo'), ['b']);
  assert.deepEqual(ids(p.open('#/board?tag=X').html, 'todo'), ['c']);
  assert.deepEqual(ids(p.open('#/board?q=zzz').html, 'todo'), []);
});

test('only who may change tasks is offered a move, and a viewer who asks is refused', async () => {
  const p = await open(FOUR);
  for (const [o, may] of [[{ person: '1' }, true], [{ person: '2' }, true], [{ person: '3' }, false], [{ readOnly: true }, false]]) {
    const html = p.open('#/board', o).html;
    for (const re of [/id="drop-move"/, /data-drag=/, /draggable="true"/, /data-action="move"/, /data-form="quick"/]) assert.equal(re.test(html), may, JSON.stringify(o) + re);
  }
  const v = p.open('#/board', { person: '3' });
  await v.act('drop', { 'data-id': 'a', 'data-to': 'done', 'data-before': '' });
  assert.equal(v.refused.name, 'Forbidden');
  assert.deepEqual(p.w.writes, []);
});

test('the arrows: disabled at the edges, named by where they lead, and what each writes', async () => {
  const p = await open(FOUR);
  const v = p.open('#/board');
  assert.match(v.html, /id="left-a"[^>]* disabled/);
  assert.match(v.html, /id="up-a"[^>]* disabled/);
  assert.match(v.html, /id="down-c"[^>]* disabled/);
  assert.match(v.html, /id="right-a"[^>]*aria-label="Move Task a to Doing"/);
  assert.match(v.html, /id="right-d"[^>]*aria-label="Move Task d to Done"/);
  const now = () => ids(v.render(), 'todo');
  await v.act('move', { 'data-id': 'a', 'data-way': 'down' });
  assert.deepEqual(now(), ['b', 'a', 'c']);
  assert.deepEqual(p.w.writes, ['tasks/items/a.toml'], 'one file');
  await v.act('move', { 'data-id': 'a', 'data-way': 'down' });
  assert.deepEqual(now(), ['b', 'c', 'a']);
  await v.act('move', { 'data-id': 'a', 'data-way': 'up' });
  assert.deepEqual(now(), ['b', 'a', 'c']);
  await v.act('move', { 'data-id': 'd', 'data-way': 'left' });
  await v.act('move', { 'data-id': 'b', 'data-way': 'right' });
  assert.deepEqual(ids(v.render(), 'doing'), ['d', 'b'], 'last in the other column');
  assert.deepEqual(v.said, [], 'the page shows it');
  const n = p.w.writes.length;
  for (const [id, way] of [['a', 'left'], ['a', 'up'], ['c', 'down'], ['zz', 'right'], ['a', 'constructor']]) {
    await v.act('move', { 'data-id': id, 'data-way': way });
  }
  assert.equal(p.w.writes.length, n);
  assert.deepEqual(v.said, [], 'an arrow that leads nowhere says nothing');
});

test('with a filter, up and down are one place among what is shown', async () => {
  const p = await open({ a: at(1, 'list = "1"\n'), b: at(2), c: at(3, 'list = "1"\n') });
  const v = p.open('#/board?list=1');
  await v.act('move', { 'data-id': 'c', 'data-way': 'up' });
  assert.deepEqual(ids(v.render(), 'todo'), ['c', 'a']);
});

test('to done: it is completed, with Undo; a repeating one goes back to To do on its next date', async () => {
  const p = await open({ a: at(1), r: at(2, 'due = "2027-01-04"\nrepeat = {every = 1, unit = "weeks"}\n') });
  const v = p.open('#/board');
  await v.act('drop', { 'data-id': 'a', 'data-to': 'done', 'data-before': '' });
  assert.equal(p.w.repo.model.task.get('a').status, 'done');
  assert.equal(v.button.label, 'Undo');
  await v.button.run(v.ctx());
  assert.equal(p.w.repo.model.task.get('a').status, 'todo');
  await v.act('drop', { 'data-id': 'r', 'data-to': 'done', 'data-before': '' });
  assert.match(v.said.at(-1), /Next: Mon 11 Jan 2027/);
  assert.equal(p.w.repo.model.task.get('r').status, 'todo');
});

test('a drop: before a card, at the end, where it was (nothing written), on a column that does not exist', async () => {
  const p = await open({ a: at(10), b: at(500), c: at(900), d: at(1024, 'status = "waiting"\n') });
  const v = p.open('#/board');
  const drop = (id, to, before) => v.act('drop', { 'data-id': id, 'data-to': to, 'data-before': before });
  await drop('a', 'todo', 'b');
  await drop('c', 'todo', '');
  assert.deepEqual(p.w.writes, []);
  await drop('c', 'todo', 'a');
  assert.deepEqual(ids(v.render(), 'todo'), ['c', 'a', 'b']);
  await drop('c', 'waiting', 'd');
  assert.deepEqual(ids(v.render(), 'waiting'), ['c', 'd']);
  const n = p.w.writes.length;
  await drop('c', 'nowhere', '');
  assert.ok(v.refused);
  assert.equal(p.w.writes.length, n);
});

test('a long column: 100 shown, how many more, and what is put last stays in sight', async () => {
  const many = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['w' + String(i).padStart(3, '0'), at((i + 1) * 1024, 'status = "waiting"\n')]));
  assert.doesNotMatch((await open(many(100))).open('#/board').html, /more, in Tasks/);
  const p = await open(Object.assign(many(101), { x: 'status = "doing"\n' }));
  const v = p.open('#/board?priority=none');
  assert.equal(ids(v.html, 'waiting').length, 100);
  assert.match(v.html, /href="#\/tasks\?[^"]*status=waiting[^"]*">and 1 more, in Tasks/);
  assert.match(v.html, /id="down-w099"[^>]* disabled/);
  await v.act('move', { 'data-id': 'x', 'data-way': 'right' });
  assert.ok(ids(v.render(), 'waiting').includes('x'));
});

test('the focus: kept where the shell put it, else on the task moved', async () => {
  const p = await open(FOUR);
  const v = p.open('#/board');
  const lost = pressed({ 'data-id': 'd', 'data-way': 'right' });
  await v.act('move', lost.attrs, lost.more);
  assert.deepEqual(lost.focused, ['card-d']);
  const kept = pressed({ 'data-id': 'a', 'data-way': 'right' }, { isConnected: true });
  await v.act('move', kept.attrs, kept.more);
  assert.deepEqual(kept.focused, []);
});

test('hostile text stays text', async () => {
  const h = JSON.stringify(HOSTILE);
  const p = await open({}, { 'tasks/items/a.toml': 'schema = 1\ntitle = ' + h + '\ntags = [' + h + ']\nlist = "1"\nassignee = "9"\n',
    'tasks/tasks.toml': 'schema = 1\n\n[[lists]]\nid = "1"\nname = ' + h + '\nposition = 1\n' });
  clean(assert, p.open('#/board').html);
});

test('where the held one lands', () => {
  const items = [{ id: 'a', top: 0, height: 10 }, { id: 'b', top: 10, height: 10 }, { id: 'c', top: 20, height: 10 }];
  assert.equal(DRAG.before([], 5, 'x'), null);
  assert.deepEqual([-5, 4, 5, 14, 24, 25, 99].map((y) => DRAG.before(items, y, 'x')), ['a', 'a', 'b', 'b', 'c', null, null]);
  assert.equal(DRAG.before(items, 12, 'b'), 'c', 'not before itself');
});

// A view with the few things drag.js uses.
function stage(movable) {
  const on = {}, pressed = [], cls = () => { const s = new Set(); return { add: (c) => s.add(c), remove: (c) => s.delete(c), has: (c) => s.has(c) }; };
  const el = (attrs, y) => ({ attrs, classList: cls(), getAttribute: (k) => attrs[k] ?? null, hasAttribute: (k) => k in attrs,
    getBoundingClientRect: () => ({ top: y, height: 10 }), closest(q) { return q === '[data-drag]' ? ('data-drag' in attrs ? this : null) : this.zone || ('data-drop' in attrs ? this : null); } });
  const cards = [el({ 'data-drag': 'a' }, 0), el({ 'data-drag': 'b' }, 10)];
  const sorted = el({ 'data-drop': 'todo', 'data-sorted': '', 'data-end': 'z' }), day = el({ 'data-drop': '2027-01-05' });
  cards.forEach((c) => { c.zone = sorted; });
  sorted.querySelectorAll = () => cards;
  const button = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, click() { pressed.push(Object.assign({}, this.attrs)); } };
  const view = { querySelector: () => (movable ? button : null), contains: () => true, addEventListener: (t, f) => { on[t] = f; }, removeEventListener: (t) => { delete on[t]; } };
  const fire = (type, target, more) => { const ev = Object.assign({ target, prevented: false, preventDefault() { this.prevented = true; }, dataTransfer: { setData() {} } }, more); on[type](ev); return ev; };
  return { view, on, fire, cards, sorted, day, pressed };
}

test('dragging: only what was picked up here is taken; a drop presses the button with the place; undone when left', () => {
  assert.equal(DRAG.mount(stage(false).view), null, 'a role that moves nothing');
  const s = stage(true), off = DRAG.mount(s.view);
  assert.equal(s.fire('dragover', s.day).prevented, false, 'a file or a task of another window');
  s.fire('drop', s.day);
  assert.deepEqual(s.pressed, []);
  s.fire('dragstart', s.cards[1]);
  assert.equal(s.fire('dragover', s.cards[0], { clientY: 2 }).prevented, true);
  assert.equal(s.cards[0].classList.has('drop-before'), true);
  s.fire('dragover', s.sorted, { clientY: 50 });
  assert.deepEqual([s.cards[0].classList.has('drop-before'), s.sorted.classList.has('drop-target')], [false, true]);
  s.fire('drop', s.cards[0], { clientY: 2 });
  s.fire('dragstart', s.cards[0]);
  s.fire('drop', s.sorted, { clientY: 50 });
  s.fire('dragstart', s.cards[0]);
  s.fire('drop', s.day, { clientY: 0 });
  assert.deepEqual(s.pressed, [{ 'data-id': 'b', 'data-to': 'todo', 'data-before': 'a' }, { 'data-id': 'a', 'data-to': 'todo', 'data-before': 'z' },
    { 'data-id': 'a', 'data-to': '2027-01-05', 'data-before': '' }]);
  s.fire('drop', s.day);
  assert.equal(s.pressed.length, 3, 'once');
  s.fire('dragstart', s.cards[0]);
  s.fire('dragend', s.cards[0]);
  s.fire('drop', s.day);
  assert.equal(s.pressed.length, 3, 'given up');
  s.fire('dragstart', s.cards[0]);
  s.fire('dragover', s.day, { clientY: 0 });
  assert.equal(s.day.classList.has('drop-target'), true);
  s.fire('dragend', s.cards[0]);
  assert.deepEqual([s.day.classList.has('drop-target'), s.cards[0].classList.has('dragging')], [false, false], 'no mark is left');
  off();
  assert.deepEqual(Object.keys(s.on), []);
});
