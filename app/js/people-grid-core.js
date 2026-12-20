// Pure logic of the inline grid of the People page (CTR-0025): which cells a click or a drag selects
// and where pasted text goes. No DOM here, so Node can test it.
(function (root) {
  // The rows (indices) from `a` to `b`, inclusive, whichever comes first: a vertical set of one column.
  function rangeBetween(a, b, rowCount) {
    // @relation(CTR-0025, scope=function)
    if (!(rowCount > 0)) return [];
    var lo = Math.max(0, Math.min(a, b)), hi = Math.min(rowCount - 1, Math.max(a, b));
    var out = [];
    for (var i = lo; i <= hi; i++) out.push(i);
    return out;
  }

  // The lines of pasted text, one value each: a spreadsheet column pastes as lines, and a row copied
  // from a sheet (tab separated) contributes its first cell. A single trailing line break is ignored.
  function parseClipboard(text) {
    // @relation(CTR-0025, scope=function)
    if (text == null || text === "") return [];
    var lines = String(text).replace(/\r\n?/g, "\n").split("\n");
    if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
    return lines.map(function (l) { return l.split("\t")[0]; });
  }

  // Where each pasted value goes. One value goes to every selected cell; several go one per selected
  // cell, top to bottom (extra lines are dropped, extra cells are left alone); several lines onto a
  // single selected cell are spread down from it. Returns [{index, value}].
  function pasteTargets(selected, rowCount, values) {
    // @relation(CTR-0025, scope=function)
    var sel = selected.slice().sort(function (a, b) { return a - b; });
    if (!sel.length || !values.length) return [];
    if (values.length === 1) return sel.map(function (i) { return { index: i, value: values[0] }; });
    if (sel.length === 1) {
      var out = [];
      for (var k = 0; k < values.length && sel[0] + k < rowCount; k++) out.push({ index: sel[0] + k, value: values[k] });
      return out;
    }
    return sel.slice(0, values.length).map(function (i, k) { return { index: i, value: values[k] }; });
  }

  // The text copied from the selected cells: one line each, top to bottom.
  function copyText(values) {
    // @relation(CTR-0025, scope=function)
    return values.join("\n");
  }

  var api = { rangeBetween: rangeBetween, parseClipboard: parseClipboard, pasteTargets: pasteTargets, copyText: copyText };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PeopleGridCore = api;
})(typeof window !== "undefined" ? window : globalThis);
