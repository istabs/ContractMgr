/*
 * What settings.toml holds that a person changes on the Settings page: the name of the organisation, its time zone
 * (STO-0016) and the role of each person (STO-0007). The counters of generated contract numbers (CTR-0010) are only
 * written by the contract services and are kept as they are.
 *
 * Only an administrator changes them. A folder that gives no role at all makes everyone an administrator (ui/who.js,
 * STO-0031), so the first roles can be given; a change that would leave roles but no administrator is refused, or
 * nobody could change them again from the page (STO-0032). Like every service: the role first, then the values
 * (FormError per field), then the rules, then one save; repo.model is never changed.
 */
// @relation(STO-0007, scope=file)
// @relation(STO-0016, scope=file)
// @relation(STO-0032, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../toml-io.js') : root.CM.tomlIo, node ? require('./common.js') : root.CM.services.common);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).services = root.CM.services || {}).settings = api;
})(typeof self !== 'undefined' ? self : globalThis, function (IO, C) {
  'use strict';

  var copy = function (map) { return Object.assign(Object.create(null), map || {}); };

  function settingsFile(m, changes) {
    return { kind: 'settings', data: Object.assign({ organisation: m.settings.organisation || '', time_zone: m.settings.time_zone || '',
      counters: copy(m.settings.counters), roles: copy(m.settings.roles) }, changes) };
  }

  // A time zone the browser knows (IANA: Europe/Lisbon), as the model checks it.
  function isZone(name) {
    try { new Intl.DateTimeFormat('en', { timeZone: name }); return true; } catch (e) { return false; }
  }

  // `fields`: organisation (at most 200), time_zone (at most 64, a zone the browser knows; empty means
  // Europe/Lisbon). Returns the new settings.
  // @relation(STO-0016, scope=function)
  async function save_settings(repo, actor, fields) {
    C.need(actor, 'admin');
    var m = repo.model;
    var v = C.form(function (add) {
      var organisation = C.text(add, 'organisation', C.field(fields, 'organisation'), { max: 200 });
      var zone = C.text(add, 'time_zone', C.field(fields, 'time_zone'), { max: 64 });
      if (zone && !isZone(zone)) { add('time_zone', ['Enter a time zone such as ' + IO.DEFAULT_TIME_ZONE + '.']); zone = null; }
      return { organisation: organisation, time_zone: zone };
    });
    await repo.save([settingsFile(m, v)]);
    return repo.model.settings;
  }

  // `roles`: {person id: 'admin' | 'editor' | 'viewer' | ''} for the people whose role changes ('' takes it away); the
  // others keep theirs, a role of an id that is no person included (the model warns of it). Each id must be a person
  // of the folder; each value a role, or empty. Errors are per person, under the field "role_<id>".
  // @relation(STO-0007, scope=function)
  // @relation(STO-0032, scope=function)
  // @relation(STO-0039, scope=function)
  async function set_roles(repo, actor, roles) {
    C.need(actor, 'admin');
    var m = await C.current(repo, ['settings.toml']); // the people as they are now; settings.toml as the page saw it
    var ids = roles !== null && typeof roles === 'object' && !Array.isArray(roles) ? Object.keys(roles) : [];
    if (!ids.length) throw C.ServiceError('Nothing to change.', { name: 'SettingsError' });
    var next = C.form(function (add) {
      var out = copy(m.settings.roles);
      ids.forEach(function (id) {
        var raw = roles[id] === null || roles[id] === undefined ? '' : String(roles[id]);
        if (!m.person.has(id)) { add('role_' + id, ['That person no longer exists.']); return; }
        if (raw === '') { delete out[id]; return; }
        if (IO.ROLES.indexOf(raw) < 0) { add('role_' + id, [C.INVALID_CHOICE]); return; }
        out[id] = raw;
      });
      return out;
    });
    var values = Object.keys(next).map(function (k) { return next[k]; });
    if (values.length && values.indexOf('admin') < 0) {
      throw C.ServiceError('At least one person must be an administrator, or nobody could change the roles again. ' +
        'Give the role of administrator to someone first.', { name: 'SettingsError' });
    }
    await repo.save([settingsFile(m, { roles: next })]);
    return repo.model.settings.roles;
  }

  // Tasks are on in a data folder that holds their file of lists or a task.
  // @relation(INT-0003, scope=function)
  function tasks_on(repo) {
    return Array.from(repo.files.keys()).some(function (p) { return p === 'tasks/tasks.toml' || p.indexOf('tasks/items/') === 0; });
  }

  // Turns them on: writes tasks/tasks.toml with no list. An administrator, once: a file that is there, also one that
  // can't be read, is never written over.
  // @relation(INT-0003, scope=function)
  async function keep_tasks(repo, actor) {
    C.need(actor, 'admin');
    await repo.refresh(); // or a colleague's lists, made since the folder was read, would be taken for none
    if (tasks_on(repo)) throw C.ServiceError('This folder already keeps tasks.', { name: 'SettingsError' });
    await repo.save([{ kind: 'lists', data: { remind_at: null, remind_before: null, lists: [] } }]);
  }

  return { save_settings: save_settings, set_roles: set_roles, tasks_on: tasks_on, keep_tasks: keep_tasks };
});
