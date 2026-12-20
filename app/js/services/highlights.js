/*
 * The highlights of the Activity report (dashboard/views.py highlights, highlight_edit, highlight_delete and the
 * HighlightForm, ACT-0008): dated notes written for the person a report is made for. Everyone reads them; editors add
 * and change them; only an administrator deletes one. highlights.toml is one file.
 */
// @relation(ACT-0008, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../util.js') : root.CM.util, node ? require('../domain/names.js') : root.CM.names,
    node ? require('../domain/days.js') : root.CM.days, node ? require('./common.js') : root.CM.services.common);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).services = root.CM.services || {}).highlights = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, N, D, C) {
  'use strict';

  var USER_MAX = 150, TEXT_MAX = 500;
  var field = C.field;
  var file = function (list) { return { kind: 'highlights', data: { highlights: list } }; };

  // `fields`: user (whom the report is for), date, text. id null adds one. Returns the highlight.
  // @relation(ACT-0008, scope=function)
  async function save_highlight(repo, actor, id, fields) {
    C.need(actor, 'editor');
    var m = repo.model, self = C.existing(new Map(m.highlights.map(function (h) { return [h.id, h]; })), id, 'highlight');
    var v = C.form(function (add) {
      var user = C.text(add, 'user', field(fields, 'user'), { required: true, max: USER_MAX });
      if (user !== null) { user = U.collapse(user); if (!user) add('user', ['Say who the report is for.']); }
      var date = C.date(add, 'date', field(fields, 'date'), { required: true });
      var text = C.text(add, 'text', field(fields, 'text'), { required: true, max: TEXT_MAX });
      if (text !== null) { text = U.collapse(text); if (!text) add('text', ['Write the highlight.']); }
      return { user: user, date: date, text: text };
    });
    var rec = Object.assign({}, self || { id: repo.newId(), created_at: repo.instant() }, v);
    var list = self ? m.highlights.map(function (h) { return h.id === rec.id ? rec : h; }) : m.highlights.concat([rec]);
    await repo.save([file(list)]);
    return repo.model.highlights.filter(function (h) { return h.id === rec.id; })[0];
  }

  // @relation(ACT-0008, scope=function)
  async function delete_highlight(repo, actor, id) {
    C.need(actor, 'admin');
    var m = repo.model, h = C.existing(new Map(m.highlights.map(function (x) { return [x.id, x]; })), id, 'highlight');
    await repo.save([file(m.highlights.filter(function (x) { return x !== h; }))]);
  }

  // The highlights of `user` (case folded, as the original compares) dated from `start` to `end`, by day and then in
  // the order they were written.
  // @relation(ACT-0008, scope=function)
  function highlight_rows(m, user, start, end) {
    var who = N.casefold(String(user || ''));
    return m.highlights.filter(function (h) { return h.date >= start && h.date <= end && N.casefold(h.user) === who; })
      .sort(function (a, b) { return D.compare(a.date, b.date) || U.compareIds(a.id, b.id); });
  }

  return { USER_MAX: USER_MAX, TEXT_MAX: TEXT_MAX, save_highlight: save_highlight, delete_highlight: delete_highlight,
    highlight_rows: highlight_rows };
});
