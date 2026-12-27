/*
 * The pure logic of the grid of real dates (TND-0033, TND-0034): which cells a selection holds, what a block copied
 * from a spreadsheet says and where it goes, how a typed date is read, and what Undo and Redo do. No DOM, so Node
 * tests it; tender-dates.js wires it to the page. (people-grid-core.js, copied from the original, knows one column.)
 *
 *   readDate(text)             "2026-11-16", '' for nothing, or null for what is no date
 *   rect(a, b)                 {top, left, bottom, right} of two cells {row, col}, whichever comes first
 *   parseBlock(text)           the rows of cells of a clipboard text (tab separated, Excel's quotes)
 *   targets(sel, block, size)  [{row, col, value}]: where each value of the block goes
 *   blockText(rows)            the clipboard text of rows of cells
 *   invert(cells)              the change {tender: {phase: {from, to}}} undone
 *   history(limit)             the changes made on the page: push, undo, undone, redo, redone, clear
 */
// @relation(TND-0033, scope=file)
// @relation(TND-0034, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./util.js') : root.CM.util);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).tenderDatesCore = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U) {
  'use strict';

  var ISO = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})$/;
  var DAY_FIRST = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})$/;
  var pad = function (s, n) { return ('0000' + s).slice(-n); };

  // A date as typed or as a spreadsheet copies it: year first, or day first (never the month first); a year of two
  // digits is of this century.
  // @relation(TND-0033, scope=function)
  function readDate(text) {
    var s = String(text === null || text === undefined ? '' : text).trim();
    if (!s) return '';
    var m = ISO.exec(s), y, mo, d;
    if (m) { y = m[1]; mo = m[3]; d = m[4]; } else {
      m = DAY_FIRST.exec(s);
      if (!m) return null;
      d = m[1]; mo = m[3]; y = m[4].length === 2 ? '20' + m[4] : m[4];
    }
    var day = y + '-' + pad(mo, 2) + '-' + pad(d, 2);
    return y !== '0000' && U.isDate(day) ? day : null;
  }

  // @relation(TND-0033, scope=function)
  function rect(a, b) {
    return { top: Math.min(a.row, b.row), left: Math.min(a.col, b.col), bottom: Math.max(a.row, b.row), right: Math.max(a.col, b.col) };
  }

  // The last line break ends the last row, it does not start one. A cell that starts with a quote ends at its closing
  // quote ("" inside is one quote), so it may hold tabs and line breaks. No text at all is no block.
  // @relation(TND-0033, scope=function)
  function parseBlock(text) {
    var s = String(text === null || text === undefined ? '' : text).replace(/\r\n?/g, '\n');
    if (s === '') return [];
    if (s.charAt(s.length - 1) === '\n') s = s.slice(0, -1);
    var rows = [[]], i = 0;
    for (;;) {
      var cell = '', close = s.charAt(i) === '"' ? closing(s, i + 1) : -1;
      if (close >= 0) {
        cell = s.slice(i + 1, close).replace(/""/g, '"');
        i = close + 1;
      } else {
        var from = i;
        while (i < s.length && s.charAt(i) !== '\t' && s.charAt(i) !== '\n') i++;
        cell = s.slice(from, i);
      }
      rows[rows.length - 1].push(cell);
      if (i >= s.length) return rows;
      if (s.charAt(i) === '\n') rows.push([]);
      i++;
    }
  }
  // The place of the quote that closes a cell, which only a tab, a line break or the end may follow; -1 when none
  // does (the quote is then text).
  function closing(s, i) {
    for (; i < s.length; i++) {
      if (s.charAt(i) !== '"') continue;
      if (s.charAt(i + 1) === '"') { i++; continue; }
      var after = s.charAt(i + 1);
      return after === '' || after === '\t' || after === '\n' ? i : -1;
    }
    return -1;
  }

  // As a spreadsheet pastes: a block fills the selection when the selection is a whole number of blocks (one value
  // fills any selection); otherwise it goes once from the selection's first cell, and what falls outside the table
  // is left out. A row of the block shorter than the others leaves the cells it does not have as they are.
  // size: {rows, cols} of the table.
  // @relation(TND-0033, scope=function)
  function targets(sel, block, size) {
    var h = block.length, w = block.reduce(function (n, r) { return Math.max(n, r.length); }, 0);
    if (!h || !w) return [];
    var rows = sel.bottom - sel.top + 1, cols = sel.right - sel.left + 1;
    if (rows % h || cols % w) { rows = h; cols = w; }
    var out = [];
    for (var r = 0; r < rows && sel.top + r < size.rows; r++) {
      for (var c = 0; c < cols && sel.left + c < size.cols; c++) {
        var value = block[r % h][c % w];
        if (value !== undefined) out.push({ row: sel.top + r, col: sel.left + c, value: value });
      }
    }
    return out;
  }

  // Every row ends with a line break, as a spreadsheet writes it: parseBlock takes the last one off, and without it a
  // last row that is empty would be lost.
  // @relation(TND-0033, scope=function)
  function blockText(rows) { return rows.map(function (r) { return r.join('\t') + '\n'; }).join(''); }

  // @relation(TND-0034, scope=function)
  function invert(cells) {
    var out = Object.create(null); // an id may be "constructor"
    Object.keys(cells).forEach(function (id) {
      out[id] = {};
      Object.keys(cells[id]).forEach(function (k) { out[id][k] = { from: cells[id][k].to, to: cells[id][k].from }; });
    });
    return out;
  }

  // undo() and redo() take the change out, and it goes to the other side only when it was saved (undone, redone): one
  // that is refused, as the date was changed elsewhere, does not stand in the way of the others.
  // @relation(TND-0034, scope=function)
  function history(limit) {
    var past = [], future = [];
    return {
      push: function (cells) { past.push(cells); if (past.length > (limit || 100)) past.shift(); future = []; },
      undo: function () { return past.pop() || null; },
      undone: function (cells) { future.push(cells); },
      redo: function () { return future.pop() || null; },
      redone: function (cells) { past.push(cells); },
      clear: function () { past = []; future = []; }
    };
  }

  return { readDate: readDate, rect: rect, parseBlock: parseBlock, targets: targets, blockText: blockText, invert: invert, history: history };
});
