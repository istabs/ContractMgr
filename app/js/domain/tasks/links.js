/*
 * Links inside the notes of a task, written [[kind:key]] or [[kind:key|label]] as in ContractMgr2's journal
 * (domain/journal-links.js): a contract by its number, a person by their reference, the others by id. Pure, and no
 * markup: parse(text) gives the pieces of the text and target(m, kind, key) what a token names, so that the page
 * builds the links with its own template and everything of the folder is escaped there (SEC-0004).
 */
// @relation(LNK-0003, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../../util.js') : root.TABS.util, node ? require('../names.js') : root.TABS.names);
  if (node) module.exports = api;
  else (root.TABS = root.TABS || {}).taskLinks = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, N) {
  'use strict';

  // report is ContractMgr2's too
  var KINDS = ['task', 'person', 'contract', 'tender', 'supplier', 'scope', 'report'];
  var TOKEN = new RegExp('\\[\\[(' + KINDS.join('|') + '):([^\\]\\[|\\r\\n]{1,80}?)(?:\\|([^\\]\\[\\r\\n]{1,80}))?\\]\\]', 'gu');

  // The pieces of a text in order: {text} and {kind, key, label, raw}; together they are the whole text.
  // @relation(LNK-0003, scope=function)
  function parse(text) {
    var s = String(text === null || text === undefined ? '' : text), out = [], from = 0, x;
    TOKEN.lastIndex = 0;
    while ((x = TOKEN.exec(s))) {
      var key = x[2].trim();
      if (!key) continue;
      if (x.index > from) out.push({ text: s.slice(from, x.index) });
      out.push({ kind: x[1], key: key, label: (x[3] || '').trim(), raw: x[0] });
      from = x.index + x[0].length;
    }
    if (from < s.length) out.push({ text: s.slice(from) });
    return out;
  }

  // What a token names: {name, params, title, archived} with the route of a record TABS has; {external: true} for a
  // record of ContractMgr2, which TABS does not read; null for a task or a person that does not exist.
  // @relation(LNK-0003, scope=function)
  function target(m, kind, key) {
    if (kind === 'task') {
      var t = m.task.get(key);
      return t ? { name: 'tasks:detail', params: { id: t.id }, title: t.title, archived: !!t.archived } : null;
    }
    if (kind === 'person') {
      var want = N.name_key(key);
      var p = want && m.people.filter(function (x) { return N.name_key(x.ref) === want; })
        .sort(function (a, b) { return U.compareIds(a.id, b.id); })[0];
      return p ? { name: 'people:edit', params: { id: p.id }, title: p.name ? p.ref + ' - ' + p.name : p.ref, archived: false } : null;
    }
    return KINDS.indexOf(kind) < 0 ? null : { external: true };
  }

  return { KINDS: KINDS, parse: parse, target: target };
});
