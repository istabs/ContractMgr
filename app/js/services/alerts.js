/*
 * The calendar file: to download, with this device's choices, or kept in the data folder as tasks/calendar.ics for the
 * calendar programs of everybody who has the folder, and then with the tasks of everybody. It changes no record.
 */
// @relation(ALR-0011, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./task-common.js') : root.TABS.services.common, node ? require('../domain/tasks/ics.js') : root.TABS.ics,
    node ? require('../model.js') : root.TABS.model);
  if (node) module.exports = api;
  else ((root.TABS = root.TABS || {}).services = root.TABS.services || {}).alerts = api;
})(typeof self !== 'undefined' ? self : globalThis, function (C, I, M) {
  'use strict';

  // opts: {kind: 'events' or 'todos', whose, before} (domain/tasks/ics.js); `folder`: only the tasks of that folder ('' is
  // the base). Without it, those of every folder: for the person who downloads it, and never to keep in a folder.
  function calendar(repo, actor, opts) {
    var all = repo.model, org = all.settings.organisation, folder = opts.folder, label = folder ? all.labels.get(folder) : '';
    var m = folder === undefined ? all : Object.assign({}, all, { tasks: all.tasks.filter(function (t) { return M.folderOf(all, 'task', t.id) === folder; }) });
    return I.calendar(m, { now: repo.instant(), person: actor.person, whose: opts.whose, before: opts.before,
      kind: opts.kind === 'todos' ? 'todos' : 'events', name: 'Tasks' + (org ? ' · ' + org : '') + (label ? ' · ' + label : '') });
  }

  // Returns {written}: false when the file already says the same.
  // @relation(ALR-0011, scope=function)
  // Everybody who subscribes to it loses what is not in it, so it is made from the folder as it is now, and not while a
  // task, the lists or the settings are not known.
  // `folder`: whose calendar, the base's when it is not said: it has the tasks of that folder and of no other.
  async function save_calendar(repo, actor, kind, folder) {
    C.need(actor, 'editor');
    await C.reread(repo);
    var m = repo.model;
    folder = folder === undefined || folder === null ? '' : folder;
    if (folder !== '' && !m.labels.has(folder)) throw C.ServiceError('That folder is not open, so its calendar was not saved.', { name: 'NotFound' });
    var files = C.blockedFiles(m, ['task', 'lists'], undefined, folder).concat(C.blockedFiles(m, ['settings']), folder ? C.blockedFiles(m, ['lists'], undefined, '') : []); // the defaults are the base's
    C.waitFor(repo, m, files.filter(function (p) { return m.unread.has(p) && C.isRecord(m, p); }), "The calendar can't be saved",
      function (n) { return 'it would lack what ' + (n === 1 ? 'that file holds' : 'those files hold'); });
    return { written: await repo.saveCalendar(calendar(repo, actor, { kind: kind, whose: 'all', folder: folder }), I.same, folder) };
  }

  return { calendar: calendar, save_calendar: save_calendar };
});
