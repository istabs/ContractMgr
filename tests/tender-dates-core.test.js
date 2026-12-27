// The pure logic of the grid of real dates: typed and pasted dates (each form, the ends of the calendar, leap days,
// what is no date), the rectangle, the clipboard text of a spreadsheet, where a block goes, undo and redo.
// @relation(TND-0033, scope=file)
// @relation(TND-0034, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../app/js/tender-dates-core.js');

const plain = (x) => JSON.parse(JSON.stringify(x));

test('readDate: year first or day first, with "-", "/" or ".", one or two digits, blanks around', () => {
  for (const t of ['2026-11-06', '2026-11-6', '2026/11/06', '2026.11.06', '06/11/2026', '6/11/2026', '06-11-2026', '06.11.2026', '06/11/26', ' 2026-11-06 ', '\t6/11/26\n']) {
    assert.equal(C.readDate(t), '2026-11-06', JSON.stringify(t));
  }
});

test('readDate: nothing is the empty date; the ends of the calendar and leap days', () => {
  for (const t of ['', '  ', null, undefined]) assert.equal(C.readDate(t), '');
  assert.equal(C.readDate('0001-01-01'), '0001-01-01');
  assert.equal(C.readDate('31/12/9999'), '9999-12-31');
  assert.equal(C.readDate('29/02/2028'), '2028-02-29');
  assert.equal(C.readDate('1/1/00'), '2000-01-01');
});

test('readDate: what is no date is null, the month first included', () => {
  for (const t of ['29/02/2026', '31/04/2026', '11/16/2026', '2026-13-01', '2026-00-10', '2026-01-00', '0000-01-01', '10000-01-01', '1/1/202', '2026-11/06',
    '06/11', '2026', '46000', 'ontem', '-', '2026-11-06x', '=TODAY()', '<b>', '2026-11-06 2026-11-07', '٢٠٢٦-11-06']) assert.equal(C.readDate(t), null, t);
});

test('rect: the corners in any order', () => {
  assert.deepEqual(C.rect({ row: 3, col: 1 }, { row: 1, col: 4 }), { top: 1, left: 1, bottom: 3, right: 4 });
  assert.deepEqual(C.rect({ row: 2, col: 2 }, { row: 2, col: 2 }), { top: 2, left: 2, bottom: 2, right: 2 });
});

test('parseBlock: rows and cells, one ending line break ignored, blank cells kept, Windows line breaks', () => {
  assert.deepEqual(C.parseBlock('a\tb\r\nc\td\r\n'), [['a', 'b'], ['c', 'd']]);
  assert.deepEqual(C.parseBlock('a'), [['a']]);
  assert.deepEqual(C.parseBlock('a\t\n\tb'), [['a', ''], ['', 'b']]);
  assert.deepEqual(C.parseBlock('\n'), [['']], 'one empty cell copied');
  assert.deepEqual(C.parseBlock('a\n\n'), [['a'], ['']]);
  for (const t of ['', null, undefined]) assert.deepEqual(C.parseBlock(t), []);
});

test('parseBlock: quoted cells hold tabs, line breaks and quotes; a quote that does not close a cell is text', () => {
  assert.deepEqual(C.parseBlock('"a\tb\nc"\td'), [['a\tb\nc', 'd']]);
  assert.deepEqual(C.parseBlock('"say ""x"""\ty'), [['say "x"', 'y']]);
  assert.deepEqual(C.parseBlock('"a\tb'), [['"a', 'b']]);
  assert.deepEqual(C.parseBlock('"a"b\tc'), [['"a"b', 'c']]);
  assert.deepEqual(C.parseBlock('""'), [['']]);
});

test('parseBlock: a long text of quotes is read in time', () => {
  const t = Date.now();
  C.parseBlock('"'.repeat(200001));
  C.parseBlock('"a\t'.repeat(20000));
  assert.ok(Date.now() - t < 3000);
});

const size = { rows: 4, cols: 3 };
const put = (sel, block) => C.targets(sel, block, size).map((x) => [x.row, x.col, x.value]);
test('targets: one value fills the selection; a block goes from the first cell, cut at the edges of the table', () => {
  assert.deepEqual(put({ top: 0, left: 1, bottom: 1, right: 2 }, [['x']]), [[0, 1, 'x'], [0, 2, 'x'], [1, 1, 'x'], [1, 2, 'x']]);
  assert.deepEqual(put({ top: 1, left: 0, bottom: 1, right: 0 }, [['a', 'b'], ['c', 'd']]), [[1, 0, 'a'], [1, 1, 'b'], [2, 0, 'c'], [2, 1, 'd']]);
  assert.deepEqual(put({ top: 3, left: 2, bottom: 3, right: 2 }, [['a', 'b'], ['c', 'd']]), [[3, 2, 'a']]);
});

test('targets: a selection of whole blocks is filled; another takes the block once; short rows leave cells alone; nothing gives nothing', () => {
  assert.deepEqual(put({ top: 0, left: 0, bottom: 3, right: 0 }, [['a'], ['b']]), [[0, 0, 'a'], [1, 0, 'b'], [2, 0, 'a'], [3, 0, 'b']]);
  assert.deepEqual(put({ top: 0, left: 0, bottom: 2, right: 0 }, [['a'], ['b']]), [[0, 0, 'a'], [1, 0, 'b']]);
  assert.deepEqual(put({ top: 0, left: 0, bottom: 0, right: 0 }, [['a', 'b'], ['c']]), [[0, 0, 'a'], [0, 1, 'b'], [1, 0, 'c']]);
  assert.deepEqual(put({ top: 0, left: 0, bottom: 0, right: 0 }, []), []);
});

test('blockText: what is copied is read back the same', () => {
  const rows = [['2026-01-02', ''], ['', '2026-01-03']];
  assert.equal(C.blockText(rows), '2026-01-02\t\n\t2026-01-03\n', 'every row ends, as a spreadsheet writes it');
  // a last row that is empty is a row too: without its end it was lost, and the date above filled the selection
  for (const r of [rows, [['2026-01-02'], ['']], [['']], [[''], ['']], [['2026-01-02']], [['', '']]]) assert.deepEqual(C.parseBlock(C.blockText(r)), r, JSON.stringify(r));
});

test('invert: from and to change places, twice gives the same; an id may be the name of a property', () => {
  const cells = Object.assign(Object.create(null), { constructor: { go: { from: '', to: '2026-01-01' } }, 7: { start: { from: '2026-01-02', to: '' } } });
  const back = C.invert(cells);
  assert.deepEqual(plain(back), { constructor: { go: { from: '2026-01-01', to: '' } }, 7: { start: { from: '', to: '2026-01-02' } } });
  assert.deepEqual(plain(C.invert(back)), plain(cells));
});

test('history: undo and redo in order; a new change ends what could be redone; a refused one is gone; the oldest go past the limit', () => {
  const h = C.history(2);
  assert.equal(h.undo(), null);
  assert.equal(h.redo(), null);
  h.push('a'); h.push('b'); h.push('c');
  assert.equal(h.undo(), 'c'); h.undone('c');
  assert.equal(h.redo(), 'c'); h.redone('c');
  assert.equal(h.undo(), 'c'); h.undone('c');
  h.push('d');
  assert.equal(h.redo(), null);
  assert.equal(h.undo(), 'd'); // refused: not given back
  assert.equal(h.redo(), null);
  assert.equal(h.undo(), 'b');
  assert.equal(h.undo(), null, 'a went past the limit');
  h.push('e'); h.clear();
  assert.equal(h.undo(), null);
});
