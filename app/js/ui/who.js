/*
 * "Who am I?" and roles (STO-0007): who the person using the page is, the role that person has in the data folder,
 * and what that lets the page show. Pure: the shell keeps the choice in localStorage under key(folder) and asks
 * actor() for the {person, role} it gives every service; pages ask can (from permissions()) and nothing else.
 *
 * The role of a person is the one settings.toml [roles] gives (admin, editor, viewer). Two cases the requirements
 * leave open are decided here (STO-0031):
 *   - a folder whose settings.toml names no role at all (a new folder, or one never given roles) has nobody to
 *     give the first one: everyone using it is an administrator, as the only person of a new organisation is;
 *   - in a folder with roles, a person without one (and nobody chosen) reads everything and changes nothing, as the
 *     original's viewer; the menubar says "no role".
 * While settings.toml can't be fully read (model.blocked), its roles are not known: nobody is an administrator by
 * the first rule, and the roles that were read apply. The folder can still be read by everyone; the menubar, the
 * 403 page and Settings say that settings.toml is the reason, with its problem (why, roleText, STO-0041).
 * A folder open for reading only, or a page in read-only mode, shows no control that changes a record, whatever
 * the role (STO-0004): permissions() is the one place that decides it.
 */
// @relation(STO-0007, scope=file)
// @relation(STO-0004, scope=file)
// @relation(STO-0031, scope=file)
// @relation(STO-0041, scope=file)
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.CM = root.CM || {}).who = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var ROLES = ['admin', 'editor', 'viewer'];
  var LABELS = { admin: 'Administrator', editor: 'Editor', viewer: 'Viewer' }; // tenants/models.py Role
  var PREFIX = 'contractmgr2.whoami.';
  var own = function (o, k) { return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k); };

  // Does the folder give roles at all? Not known while settings.toml can't be fully read.
  // @relation(STO-0031, scope=function)
  function hasRoles(m) {
    if (m.blocked && m.blocked.has('settings.toml')) return true;
    return Object.keys(m.settings && m.settings.roles ? m.settings.roles : {}).length > 0;
  }

  // The role of person `id` ('admin', 'editor', 'viewer' or null for none).
  // @relation(STO-0007, scope=function)
  // @relation(STO-0031, scope=function)
  function roleOf(m, id) {
    if (!hasRoles(m)) return 'admin';
    if (typeof id !== 'string' || !m.person.has(id)) return null;
    var r = own(m.settings.roles, id) ? m.settings.roles[id] : null;
    return ROLES.indexOf(r) >= 0 ? r : null;
  }

  // The person chosen, as kept in the browser: an id of a person of the folder, else null (a person deleted or
  // renamed in another folder, a value written by something else).
  function chosen(m, raw) { return typeof raw === 'string' && m.person.has(raw) ? raw : null; }

  // What every service is given as the person acting (common.js): {person, role}.
  // @relation(STO-0007, scope=function)
// @relation(STO-0033, scope=file)
  function actor(m, raw) {
    var person = chosen(m, raw);
    return { person: person, role: roleOf(m, person) };
  }

  // What the page may show: {edit, admin} (editor and administrator controls); nothing in a folder open for reading.
  // @relation(STO-0004, scope=function)
  // @relation(STO-0007, scope=function)
  function permissions(a, readOnly) {
    if (readOnly) return { edit: false, admin: false };
    var r = a && a.role;
    return { edit: r === 'admin' || r === 'editor', admin: r === 'admin' };
  }

  function label(role) { return own(LABELS, role) ? LABELS[role] : 'no role'; }

  // The problem of settings.toml that keeps the roles from being known (it is not understood, or read with a part left
  // out, or in use by another program: model.blocked): its first error, as the problems list shows it; null when the
  // roles are known (STO-0041).
  // @relation(STO-0041, scope=function)
  function settingsProblem(m) {
    if (!m || !m.blocked || !m.blocked.has('settings.toml')) return null;
    var p = (m.problems || []).filter(function (x) { return x.file === 'settings.toml' && x.level === 'error'; })[0];
    return p ? (p.where ? p.where + ' ' : '') + p.message : 'it could not be read';
  }

  // Why the page offers no change to the person acting `a` (STO-0041): null (it does), 'read-only' (the folder is
  // open for reading only, whatever the role), 'settings' (no role is known for the person while settings.toml has a
  // problem) or 'role' (nobody chosen, or a role that is not enough).
  // @relation(STO-0041, scope=function)
  function why(m, a, readOnly) {
    if (readOnly) return 'read-only';
    var r = a && a.role;
    if (r === 'admin' || r === 'editor') return null;
    return !r && settingsProblem(m) ? 'settings' : 'role';
  }

  // The role as the menubar shows it beside "Who am I?": the role, "no role", or "roles unknown" while settings.toml
  // has a problem and gives the person none (STO-0041).
  // @relation(STO-0041, scope=function)
  function roleText(m, a) {
    var r = a && a.role;
    if (own(LABELS, r)) return LABELS[r];
    return settingsProblem(m) ? 'roles unknown' : 'no role';
  }

  // The key of the choice in localStorage, per data folder: `folder` is the shell's key of the folder ("demo",
  // "files:<name>" for one opened read-only, "folder:<key>" for one chosen with the folder chooser, whose key is kept
  // with its handle). Never in the folder: who uses this browser is not data of the organisation.
  // @relation(STO-0007, scope=function)
  function key(folder) { return PREFIX + String(folder); }

  // The people as the menu offers them: "CSA - Carla Sá Antunes", in the order of the references.
  function options(m, compare) {
    return m.people.slice().sort(function (a, b) { return compare(a.ref, b.ref) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); })
      .map(function (p) { return { id: p.id, label: p.name ? p.ref + ' - ' + p.name : p.ref, role: roleOf(m, p.id) }; });
  }

  // May `a` change the record `r` of the model (a task or a list; null: a new one)? With one folder it is the role's
  // answer; a record that is no longer in the model is nobody's to change.
  // @relation(INT-0001, scope=function)
  function canEdit(m, a, readOnly, folders, r) {
    if (r && !['task', 'list', 'person', 'title'].some(function (k) { return m[k].get(r.id) === r; })) return false;
    return permissions(a, readOnly).edit;
  }

  return { canEdit: canEdit, ROLES: ROLES, LABELS: LABELS, PREFIX: PREFIX, hasRoles: hasRoles, roleOf: roleOf, chosen: chosen, actor: actor,
    permissions: permissions, label: label, key: key, options: options, settingsProblem: settingsProblem, why: why, roleText: roleText };
});
