// The columns of the board and where a moved record goes (domain/tasks/board.js).
// @relation(BRD-0001, scope=file)
// @relation(BRD-0002, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../../app/js/domain/tasks/board.js');
const { model, task } = require('./example.js');

const rec = (id, position) => ({ id, position });
// The order after the changes are applied
function placed(records, moved, index) {
  const changes = B.place(records, moved, index);
  const all = new Map(records.map((r) => [r.id, { ...r }]));
  all.set(moved.id, { ...moved });
  for (const c of changes) {
    assert.ok(Number.isSafeInteger(c.position), 'a whole number that a file holds');
    all.get(c.id).position = c.position;
  }
  return { changes, order: [...all.values()].sort(B.compare).map((r) => r.id) };
}

test('columns: each status, ordered by position, none last, archived left out', () => {
  const tasks = model([{ id: 'b' }, { id: 'a' }, { id: 'c', position: 5 }, { id: 'd', status: 'done' }, { id: 'e', archived: true }]).tasks;
  const cols = B.columns(tasks);
  assert.deepEqual(cols.map((c) => c.status), ['todo', 'doing', 'waiting', 'done']);
  assert.deepEqual(cols[0].tasks.map((t) => t.id), ['c', 'a', 'b']);
  assert.deepEqual(cols[3].tasks.map((t) => t.id), ['d']);
  assert.deepEqual(B.columns([]).map((c) => c.tasks.length), [0, 0, 0, 0]);
});

test('into an empty column, at the ends and between: only the moved one changes', () => {
  const two = [rec('a', 1024), rec('b', 2048)];
  assert.deepEqual(placed([], rec('m', null), 0).changes, [{ id: 'm', position: 0 }]);
  for (const [index, order] of [[0, 'mab'], [1, 'amb'], [2, 'abm'], [99, 'abm'], [-3, 'mab']]) {
    const r = placed(two, rec('m', 7), index);
    assert.equal(r.order.join(''), order);
    assert.deepEqual(r.changes.map((c) => c.id), ['m']);
  }
});

test('where it already is, nothing changes', () => {
  const three = [rec('a', 1024), rec('b', 2048), rec('c', 3072)];
  assert.deepEqual(B.place(three, three[1], 1), []);
});

test('no room between neighbours: as few others as needed', () => {
  const r = placed([rec('a', 1), rec('b', 2), rec('c', 5000)], rec('m', null), 1);
  assert.equal(r.order.join(''), 'ambc');
  assert.deepEqual(r.changes.map((c) => c.id).sort(), ['b', 'm']);
  assert.equal(placed([rec('a', 100), rec('b', 100)], rec('m', 100), 1).order.join(''), 'amb');
});

test('records without a position get one when something is put after them', () => {
  const r = placed([rec('b', null), rec('a', null), rec('z', 10)], rec('m', null), 2);
  assert.equal(r.order.join(''), 'zamb');
  assert.deepEqual(r.changes.map((c) => c.id).sort(), ['a', 'm'], 'b stays without, last');
  assert.equal(placed([rec('a', null), rec('b', null)], rec('m', null), 2).order.join(''), 'abm');
});

test('the ends of the numbers: renumbered rather than passed', () => {
  const max = Number.MAX_SAFE_INTEGER;
  assert.equal(placed([rec('a', max - 1), rec('b', max)], rec('m', null), 2).order.join(''), 'abm');
  assert.equal(placed([rec('a', -max), rec('b', -max + 1)], rec('m', null), 0).order.join(''), 'mab');
  assert.equal(placed([rec('a', -max), rec('b', max)], rec('m', null), 1).order.join(''), 'amb');
});

test('many moves in a row keep the order asked for', () => {
  let list = [];
  const want = [];
  let seed = 7;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 300; i++) {
    const old = want.length && rnd(2) ? want[rnd(want.length)] : 'r' + i;
    const moved = list.find((r) => r.id === old) || rec(old, null);
    if (want.includes(old)) want.splice(want.indexOf(old), 1);
    const at = rnd(2) ? Math.min(1, want.length) : rnd(want.length + 1);
    want.splice(at, 0, old);
    const changes = B.place(list, moved, at);
    if (!list.includes(moved)) list = list.concat(moved);
    for (const c of changes) list.find((r) => r.id === c.id).position = c.position;
    assert.deepEqual([...list].sort(B.compare).map((r) => r.id), want);
  }
});

test('move: a column and a place; done completes; unknown task or status is nothing', () => {
  const m = model([{ id: 'a', position: 1024 }, { id: 'b', status: 'doing', position: 1024 }]);
  m.task.set('a', m.tasks[0]);
  m.task.set('b', m.tasks[1]);
  assert.deepEqual(B.move(m, 'a', 'doing', 0), { status: 'doing', changes: [{ id: 'a', position: 0 }], completes: false });
  assert.equal(B.move(m, 'a', 'done', 0).completes, true);
  assert.equal(B.move(m, 'x', 'done', 0), null);
  assert.equal(B.move(m, 'a', 'gone', 0), null);
  assert.equal(task({ id: 'a' }).position, null);
});
