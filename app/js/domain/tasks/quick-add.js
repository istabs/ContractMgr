/*
 * A task from one line of text: "Call the supplier !high #legal @abs ^work due:2027-01-05 14:00". Pure.
 *
 *   !low !medium !high !urgent   priority (!none: none)          #tag or #"two words"     a tag (not only digits: "#3" is text)
 *   @ref or @"two words"         assignee          ^list or ^"two words"    list
 *   due:DAY  start:DAY           DAY is YYYY-MM-DD, today, tomorrow, mon ... sun (the next one, today included),
 *                                +3d or +2w
 *   HH:MM, right after due:      the time
 *
 * A word that starts like one of these and cannot be understood (an unknown person, a day that does not exist, a
 * second priority) stays in the title and is listed in `unknown`, so that nothing typed is lost. "\" before a word
 * keeps it as text.
 */
// @relation(TSK-0009, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../../util.js') : root.TABS.util, node ? require('../days.js') : root.TABS.days,
    node ? require('../names.js') : root.TABS.names, node ? require('../../toml-io.js') : root.TABS.tomlIo);
  if (node) module.exports = api;
  else (root.TABS = root.TABS || {}).quickAdd = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, D, N, IO) {
  'use strict';

  var PIECE = /[#@^]"[^"]*"|\S+/g;
  var DAY_NAMES = IO.WEEKDAYS; // mon ... sun, as the files write them

  // The day a text of due: or start: names, or null.
  function dayOf(text, today) {
    var s = text.toLowerCase(), m, n = D.number(today), k = DAY_NAMES.indexOf(s);
    if (s === 'today') return today;
    if (s === 'tomorrow') n += 1;
    else if (k >= 0) n += (k - D.weekday(today) + 7) % 7;
    else if ((m = /^\+(\d{1,4})([dw])$/.exec(s))) n += +m[1] * (m[2] === 'w' ? 7 : 1);
    else return U.isDate(text) ? text : null;
    return n > D.number('9999-12-31') ? null : D.iso(n);
  }

  function byName(list, field, name) {
    var key = N.name_key(name);
    return key ? list.filter(function (x) { return N.name_key(x[field]) === key; })
      .sort(function (a, b) { return (a.archived ? 1 : 0) - (b.archived ? 1 : 0) || U.compareIds(a.id, b.id); })[0] : undefined;
  }

  // In how many folders there is a list of that name, archived ones too.
  function folders(m, name) {
    var key = N.name_key(name);
    return new Set(m.lists.filter(function (l) { return N.name_key(l.name) === key; }).map(function (l) { return (m.folderOf && m.folderOf.list.get(l.id)) || ''; })).size;
  }

  // The fields of the task and what was not understood: {title, priority, tags, assignee, list, due, due_time, start,
  // unknown: [{text, why}]}. `today` is the organisation's day (status.today).
  // @relation(TSK-0009, scope=function)
  function parse(m, line, today) {
    var out = { title: '', priority: 'none', tags: [], assignee: null, list: null, due: null, due_time: null, start: null, unknown: [] };
    var words = [], seenTags = new Set(), afterDue = false;
    var pieces = String(line === null || line === undefined ? '' : line).match(PIECE) || [];
    pieces.forEach(function (piece) {
      var timeHere = afterDue, x;
      afterDue = false;
      var keep = function (why) { words.push(piece); if (why) out.unknown.push({ text: piece, why: why }); };
      if (piece.charAt(0) === '\\' && piece.length > 1) return words.push(piece.slice(1));
      if (timeHere && U.isTime(piece)) { out.due_time = piece; return; }
      var mark = piece.charAt(0), rest = piece.slice(1);
      var value = /^".*"$/.test(rest) ? rest.slice(1, -1) : rest;
      if (mark === '!' && rest) {
        var p = rest.toLowerCase();
        if (IO.PRIORITIES.indexOf(p) < 0) return keep('is not a priority');
        if (p === 'none') return;
        if (out.priority !== 'none') return keep('is a second priority');
        out.priority = p;
      } else if (mark === '#' && value) {
        var key = N.name_key(value);
        if (!key || /^\d+$/.test(value)) return keep(null);
        if (U.charLength(value) > 50) return keep('is longer than 50 characters');
        if (seenTags.has(key)) return;
        seenTags.add(key);
        out.tags.push(m.tags && m.tags.has(key) ? m.tags.get(key).name : U.collapse(value));
      } else if (mark === '@' && value) {
        var person = byName(m.people, 'ref', value);
        if (!person) return keep('is not a person of the folder');
        if (out.assignee) return keep('is a second person');
        out.assignee = person.id;
      } else if (mark === '^' && value) {
        var list = byName(m.lists, 'name', value);
        if (!list) return keep('is not a list of the folder');
        // guessed wrong, the title would be read by who may not (TSK-0014)
        if (folders(m, value) > 1) return keep('is a list in more than one folder');
        if (out.list) return keep('is a second list');
        out.list = list.id;
      } else if ((x = /^(due|start):(.*)$/i.exec(piece))) {
        var field = x[1].toLowerCase(), day = dayOf(x[2], today);
        if (!day) return keep('is not a day');
        if (out[field]) return keep('is a second ' + field + ' date');
        out[field] = day;
        afterDue = field === 'due';
      } else words.push(piece);
    });
    out.title = words.join(' ');
    return out;
  }

  return { parse: parse, dayOf: dayOf };
});
