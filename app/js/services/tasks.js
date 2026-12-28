/*
 * What a person does with a task. Every action but one writes one file: moving a task on the board may also give new
 * positions to neighbours (domain/tasks/board.js), written after it.
 *
 * An editor or an administrator does all of it, deleting included (archiving keeps the task). `fields` holds only what
 * changes: a field that is not given stays as it is, and one sent back as it was is kept as written, even when a rule
 * is broken in it (it was written by hand, or by another program). A refusal throws and writes nothing: a ServiceError
 * (common.js) or a RepoError (repo.js: conflict, blocked, stale, a failed write). repo.model is never changed.
 */
// @relation(TSK-0010, scope=file)
// @relation(TSK-0011, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../util.js') : root.TABS.util, node ? require('../toml-io.js') : root.TABS.tomlIo,
    node ? require('../model.js') : root.TABS.model, node ? require('../domain/days.js') : root.TABS.days,
    node ? require('../domain/names.js') : root.TABS.names, node ? require('../domain/tasks/recurrence.js') : root.TABS.recurrence,
    node ? require('../domain/tasks/status.js') : root.TABS.taskStatus, node ? require('../domain/tasks/board.js') : root.TABS.taskBoard,
    node ? require('../domain/tasks/calendar.js') : root.TABS.taskCalendar, node ? require('../domain/tasks/quick-add.js') : root.TABS.quickAdd,
    node ? require('./task-common.js') : root.TABS.services.common, node ? require('../domain/tasks/ics.js') : root.TABS.ics);
  if (node) module.exports = api;
  else ((root.TABS = root.TABS || {}).services = root.TABS.services || {}).tasks = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, IO, M, D, N, R, S, B, K, Q, C, I) {
  'use strict';

  var MINUTES = 525600;
  // a value that can't be written as JSON (it holds itself, or a BigInt) is the same as nothing
  var same = function (a, b) { try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; } };

  function emptyTask(repo, m, actor) {
    var t = { id: repo.newId() };
    IO.SCHEMAS.task.top.forEach(function (f) { t[f.name] = IO.emptyOf(f); });
    IO.SCHEMAS.task.arrays.forEach(function (a) { t[a.name] = []; });
    return Object.assign(t, { created_at: repo.instant(), created_by: C.actorId(m, actor) });
  }

  // The task a service was given the id of; refused when it is gone. One whose file is there and not understood (a
  // change made elsewhere, read meanwhile) is said so: it is not gone.
  // @relation(STO-0049, scope=function)
  function taskOf(repo, m, id) { return C.lookup(repo, m, 'task', id, 'task'); }

  /* ---------- the fields ---------- */

  // The notes: as written, but for the line breaks of the browser's text area; only blanks is none.
  // @relation(STO-0015, scope=function)
  function notes(add, raw, stored) {
    var s = raw === null || raw === undefined ? '' : String(raw);
    if (stored && (s === stored || s === stored.replace(/\u0000/g, '\uFFFD').replace(/\r\n?/g, '\n'))) return stored;
    s = s.replace(/\r\n?/g, '\n');
    if (s.indexOf('\u0000') >= 0) add('notes', [C.MESSAGES.nullChar]);
    return D.strip(s) ? s : '';
  }

  // The tags: a list, or a text with commas. Written as the folder already writes them; one the task has stays as it is.
  // @relation(LST-0002, scope=function)
  // `folder`: that of the task: a tag is spelled as the tasks its readers can open spell it.
  function tags(add, m, raw, stored, folder) {
    var list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [], seen = new Set(), out = [];
    if (same(list, stored)) return stored;
    list.forEach(function (x) {
      var name = C.cleanName(typeof x === 'string' ? x : ''), key = N.name_key(name);
      if (!name || seen.has(key)) return;
      seen.add(key);
      var mine = stored.filter(function (t) { return N.name_key(t) === key; })[0];
      if (mine !== undefined) { out.push(mine); return; } // as the task has it, whatever rule it breaks (STO-0040)
      if (name.indexOf('\u0000') >= 0) { add('tags', [C.MESSAGES.nullChar]); return; }
      if (U.charLength(name) > 50) { add('tags', ["'" + name.slice(0, 20) + "...' is longer than 50 characters."]); return; }
      out.push(spelled(m, key, folder) || name);
    });
    return out;
  }

  // The tag as most tasks of the base and of `folder` write it (as model.js, of equals the first); null when none has it.
  function spelled(m, key, folder) {
    var tag = m.tags.get(key), n = new Map(), best = null;
    if (!tag) return null;
    if (!m.folders.length) return tag.name;
    tag.tasks.forEach(function (id) {
      var of = M.folderOf(m, 'task', id);
      if (of && of !== folder) return;
      m.task.get(id).tags.forEach(function (x) { var name = U.collapse(x); if (N.name_key(x) === key) n.set(name, (n.get(name) || 0) + 1); });
    });
    n.forEach(function (k, name) { if (best === null || k > n.get(best) || (k === n.get(best) && name < best)) best = name; });
    return best;
  }

  // The links: a list of "kind:id". A link the task has may be sent back whatever it names (STO-0040). `folder`: where the
  // task is kept; `from`: the folder it comes from, when it moves: what it already has is looked at too (LNK-0005).
  // Leaving a restricted folder, a link to a task that is not found is refused as well: the task may be one of that
  // folder whose file is not there just now, and its id would be read by everybody (Gate C).
  // @relation(LNK-0001, scope=function)
  // @relation(STO-0040, scope=function)
  function links(add, m, self, raw, folder, from) {
    var moving = from !== undefined;
    var list = Array.isArray(raw) ? raw : C.blank(raw) ? [] : String(raw).split(/[\s,]+/).filter(Boolean);
    return Array.from(new Set(list)).filter(function (x) {
      var kind = String(x).split(':')[0], id = String(x).slice(kind.length + 1), why = null, had = self.links.indexOf(x) >= 0;
      var task = kind === 'task' && id !== self.id, other = task ? M.folderOf(m, 'task', id) : '';
      var lost = task && moving && from !== '' && !m.task.has(id);
      if (had && !(moving && ((other && other !== folder) || lost))) return true;
      if (other && other !== folder) why = 'names a task of ' + C.folderLabel(m, other) + ', which not everybody who can open this task can open.';
      else if (had && lost) why = "names a task that is not found, so it can't be told who may open it. Remove the link before moving the task.";
      else if (typeof x !== 'string' || !IO.LINK.test(x) || M.LINK_KINDS.indexOf(kind) < 0) why = 'is not a link such as contract:12.';
      else if (kind === 'task' && id === self.id) why = 'is this task itself.';
      else if ((kind === 'task' || kind === 'person') && !m[kind].has(id)) {
        why = C.unknown(m, kind, id) ? 'names a ' + kind + " that can't be checked now: its file is not understood." : 'names a ' + kind + ' that does not exist.';
      }
      if (why) add('links', ["'" + String(x).slice(0, 60) + "' " + why]);
      return !why;
    });
  }

  // The repetition: null (or "every" empty), or {every, unit, weekdays, day, from, until}. What the unit does not use
  // is left out, as a form may send the fields it hides.
  // @relation(REC-0001, scope=function)
  function repeat(add, raw, stored) {
    if (raw === null || raw === undefined || raw === '' || typeof raw !== 'object' || C.blank(raw.every)) return null;
    if (same(raw, stored)) return stored;
    var problems = [], put = function (k, list) { problems = problems.concat(list || []); };
    var out = { every: C.int(put, 'every', raw.every, 1, 999), unit: C.oneOf(put, 'unit', C.field(raw, 'unit'), IO.UNITS, null), weekdays: [], day: null,
      from: C.oneOf(put, 'from', C.field(raw, 'from'), ['due', 'done'], 'due'), until: C.date(put, 'until', C.field(raw, 'until')) };
    if (!out.unit && !problems.length) problems.push('Choose days, weeks, months or years.');
    if (out.from === 'due' && out.unit === 'weeks') {
      var days = [].concat(C.field(raw, 'weekdays') || []);
      if (days.some(function (x) { return IO.WEEKDAYS.indexOf(x) < 0; })) put('weekdays', [C.MESSAGES.choice]);
      out.weekdays = IO.WEEKDAYS.filter(function (x) { return days.indexOf(x) >= 0; });
    }
    if (out.from === 'due' && (out.unit === 'months' || out.unit === 'years')) out.day = C.int(put, 'day', C.field(raw, 'day'), 1, 31);
    add('repeat', problems);
    return problems.length ? null : out;
  }

  // An id for a line or a reminder: the one it has, when the task has it and no other of the list took it; else a new one.
  // Two people who each add one in a copy of the folder then never give the same id.
  function idOf(repo, raw, stored, used) {
    var id = raw && typeof raw.id === 'string' && stored.some(function (x) { return x.id === raw.id; }) && !used.has(raw.id) ? raw.id : repo.newId();
    used.add(id);
    return id;
  }

  // The checklist: [{id, text, done}] in the order of the person; a line without text is left out.
  // @relation(TSK-0003, scope=function)
  function checklist(add, repo, raw, stored) {
    var used = new Set(), out = [];
    if (!Array.isArray(raw) && !C.blank(raw)) add('checklist', ['The checklist must be a list of lines.']);
    (Array.isArray(raw) ? raw : []).forEach(function (x, i) {
      var mine = stored.filter(function (s) { return x && s.id === x.id; })[0];
      var put = function (k, list) { if (list) add('checklist', list.map(function (e) { return 'Line ' + (i + 1) + ': ' + e; })); };
      var text = C.text(put, 'text', C.field(x, 'text'), { max: 300, stored: mine ? mine.text : undefined });
      if (text !== null) text = text === (mine && mine.text) ? text : text.replace(/[\r\n]+/g, ' ');
      // a line the task has without a text, sent back so, stays (STO-0040)
      if (text || (text === '' && mine && mine.text === '' && !used.has(mine.id))) out.push({ id: idOf(repo, x, stored, used), text: text, done: C.bool(C.field(x, 'done')) });
    });
    return out;
  }

  // The reminders: [{id, before}] in minutes or [{id, at}], a moment with its zone, or "2027-01-08T09:00" as a form
  // gives it, in the time zone of the organisation. One with neither is left out.
  // @relation(ALR-0001, scope=function)
  // @relation(ALR-0012, scope=function)
  function reminders(add, repo, m, raw, stored) {
    var used = new Set(), out = [];
    if (!Array.isArray(raw) && !C.blank(raw)) add('reminders', ['The reminders must be a list.']);
    (Array.isArray(raw) ? raw : []).forEach(function (x, i) {
      var put = function (k, list) { if (list) add('reminders', list.map(function (e) { return 'Reminder ' + (i + 1) + ': ' + e; })); };
      var before = C.field(x, 'before'), at = C.field(x, 'at'), local, value;
      var mine = stored.filter(function (s) { return x && s.id === x.id; })[0];
      if (mine && !used.has(mine.id) && (before === undefined ? null : before) === mine.before && (at === undefined ? null : at) === mine.at) { used.add(mine.id); out.push(mine); return; }
      if (!C.blank(at)) {
        local = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(:[0-5]\d)?$/.exec(D.strip(String(at)));
        value = local ? (U.isDate(local[1]) && U.isTime(local[2]) ? U.instantOf(D.instant(local[1], local[2] + (local[3] || ':00'), m.timeZone)) : undefined) : U.instantOf(String(at));
        if (!value) { put('at', ['Enter a day and a time that exist.']); return; }
        out.push({ id: idOf(repo, x, stored, used), before: null, at: value });
      } else if (!C.blank(before)) {
        value = C.int(put, 'before', before, 0, MINUTES);
        if (value !== null) out.push({ id: idOf(repo, x, stored, used), before: value, at: null });
      }
    });
    return out;
  }

  // The rules between fields (TSK-0002), here refused: only those with a field this save changes, so that a task whose
  // rule was already broken can still be renamed.
  // @relation(TSK-0010, scope=function)
  function rules(add, t, self) {
    var changed = function () { return Array.prototype.some.call(arguments, function (k) { return !same(t[k], self[k]); }); };
    if (t.start && t.due && t.start > t.due && changed('start', 'due')) add('start', ['The start is after the due date.']);
    if (t.due_time && !t.due && changed('due_time', 'due')) add('due_time', ['Give a due date for this time.']);
    if (t.repeat && changed('repeat', 'due')) {
      if (t.repeat.from === 'due' && !t.due) add('repeat', ['Give a due date to repeat from, or repeat from the completion.']);
      if (t.repeat.until && t.due && t.due > t.repeat.until) add('repeat', ['The last day is before the due date.']);
    }
    if (!t.due && changed('reminders', 'due') && t.reminders.some(function (x) { return x.before !== null && !x.at; })) {
      add('reminders', ['Give a due date to be reminded before it, or remind at a moment.']);
    }
  }

  /* ---------- the state ---------- */

  // A new task goes last in its column. Without a position it already is, unless every other has one.
  function lastPosition(m, status) {
    var column = m.tasks.filter(function (t) { return t.status === status && !t.archived; });
    if (!column.length || column.some(function (t) { return t.position === null; })) return null;
    var p = column.reduce(function (n, t) { return Math.max(n, t.position); }, -Infinity) + B.STEP;
    return Number.isSafeInteger(p) ? p : null;
  }

  // The task with the status `to`: done completes it (a repeating one moves on instead) and leaving done clears the
  // completion. {task, next}.
  // @relation(TSK-0011, scope=function)
  function withStatus(repo, m, actor, t, to) {
    if (to === t.status) return { task: t, next: null };
    if (to === 'done') return R.complete(t, repo.instant(), C.actorId(m, actor), m.timeZone);
    if (t.status !== 'done') return { task: Object.assign({}, t, { status: to }), next: null };
    // the last date of a repetition is kept among its completions: taken back, it is not one. It is the one made at
    // the moment the task was done, wherever the clock of another computer put the others
    var mine = -1;
    t.completions.forEach(function (c, i) { if (c.at === t.done_at && (c.by || null) === (t.done_by || null)) mine = i; });
    return { task: Object.assign({}, t, { status: to, done_at: null, done_by: null,
      completions: mine < 0 ? t.completions : t.completions.filter(function (c, i) { return i !== mine; }) }), next: null };
  }

  function textOf(t) { return IO.serialize('task', t); }
  function change(t) { return { kind: 'task', id: t.id, data: t }; }
  // Refuses what would leave one task as two, or bring back another copy of it, while it is in more than one folder.
  function onlyOne(m, self, what, but) {
    var other = (m.twins.get(self.id) || []).filter(function (x) { return x.folder !== but; })[0];
    if (other) throw C.ServiceError("'" + self.title + "' is also in " + C.folderLabel(m, other.folder) + ', as ' + other.path + ", so it can't be " + what + '. Remove that copy first.', { name: 'TaskError' });
  }
  // The fields in which two copies of a task differ, but for the list, which is of its folder, and the place on the board.
  function differing(a, b) {
    return Object.keys(a).filter(function (k) { return ['id', 'list', 'position'].indexOf(k) < 0 && !same(a[k], b[k]); });
  }

  // Writes the task unless it is what it was. `seen`: the text its form was drawn from (STO-0050).
  async function put(repo, self, t, seen) {
    if (!self || textOf(self) !== textOf(t)) await repo.save([change(t)], self ? C.seenOf('task', t.id, seen, repo.model) : undefined);
    return repo.model.task.get(t.id);
  }

  /* ---------- the actions ---------- */

  // Where the task is to be kept: the folder said, else that of the list chosen, else where it is (a new one: the base).
  function folderFor(m, fields, self, from) {
    var folder = C.field(fields, 'folder'), list = C.field(fields, 'list');
    if (folder !== undefined && folder !== null) {
      if (folder !== '' && !(typeof folder === 'string' && m.labels.has(folder))) throw C.ServiceError('That folder is not open, so nothing was saved.', { name: 'NotFound' });
      return folder;
    }
    return typeof list === 'string' && m.list.has(list) && !(self && self.list === list) ? M.folderOf(m, 'list', list) : from;
  }

  // Creates a task (id null) or changes one. `fields`: title, list, status, priority, start, due, due_time, repeat,
  // assignee, tags, links, notes, checklist, reminders, archived. Returns the task as saved.
  // Also folder ('' is the base), for a task with no list: a task is kept in the folder of its list. Changing it, or
  // choosing a list of another folder, moves the task there with the other changes. Who can read it changes then, so it
  // is a refusal, 'Moving' (error.move: {from, to}), until fields.move is the folder it goes to: the person was asked.
  // `seen`: what repo.seen('task', id) gave when the form was drawn. With it, a task that was read again since, by
  // another action or when the window got the focus, is asked about like one changed elsewhere (STO-0050).
  // When a link to another record is chosen, what changed in the folder is read again first, so that one deleted
  // meanwhile is refused (STO-0039).
  // @relation(TSK-0010, scope=function)
  // @relation(STO-0039, scope=function)
  // @relation(STO-0050, scope=function)
  async function save_task(repo, actor, id, fields, seen) {
    C.need(actor, 'editor');
    var m = repo.model, fresh = id === null || id === undefined, self = fresh ? null : taskOf(repo, m, id);
    var linked = ['list', 'assignee', 'links'].some(function (k) { return C.given(fields, k) && !C.blank(fields[k]) && !same(fields[k], self ? self[k] : []); }) || !C.blank(C.field(fields, 'folder'));
    // back to the base is a move too
    if (self && C.field(fields, 'folder') === '' && M.folderOf(m, 'task', self.id)) linked = true;
    if (linked) {
      m = await C.current(repo, self ? [M.pathOf(m, 'task', self.id)] : []);
      if (self) self = taskOf(repo, m, id);
    }
    var was = self || emptyTask(repo, m, actor), status = was.status;
    var from = self ? M.folderOf(m, 'task', self.id) : '', to = folderFor(m, fields, self, from), moving = !!self && to !== from;
    var t = C.form(function (add) {
      var out = Object.assign({}, was), given = function (k) { return C.given(fields, k); };
      if (fresh || given('title')) {
        var title = C.text(add, 'title', C.field(fields, 'title'), { required: true, max: 300, stored: self ? self.title : undefined });
        out.title = title === null || title === was.title ? was.title : title.replace(/[\r\n]+/g, ' ');
      }
      var had = moving ? null : was.list; // a list is of its folder: it does not go with the task
      if (given('list')) out.list = C.link(add, 'list', fields.list, m, 'list', had); else out.list = had;
      if (out.list && out.list !== had && M.folderOf(m, 'list', out.list) !== to) add('list', ['That list is of ' + C.folderLabel(m, M.folderOf(m, 'list', out.list)) + ', not of ' + C.folderLabel(m, to) + '.']);
      if (given('assignee')) out.assignee = C.link(add, 'assignee', fields.assignee, m, 'person', was.assignee);
      if (given('status') && !C.blank(fields.status)) status = C.oneOf(add, 'status', fields.status, IO.STATUSES, 'todo'); // none chosen: as it is
      if (given('priority')) out.priority = C.oneOf(add, 'priority', fields.priority, IO.PRIORITIES, 'none');
      if (given('start')) out.start = C.date(add, 'start', fields.start);
      if (given('due')) out.due = C.date(add, 'due', fields.due);
      if (given('due_time')) out.due_time = C.time(add, 'due_time', fields.due_time);
      if (given('repeat')) out.repeat = repeat(add, fields.repeat, was.repeat);
      if (given('tags')) out.tags = tags(add, m, fields.tags, was.tags, to);
      if (given('links') || moving) out.links = links(add, m, was, given('links') ? fields.links : was.links, to, moving ? from : undefined);
      if (given('notes')) out.notes = notes(add, fields.notes, was.notes);
      if (given('checklist')) out.checklist = checklist(add, repo, fields.checklist, was.checklist);
      if (given('reminders')) out.reminders = reminders(add, repo, m, fields.reminders, was.reminders);
      if (given('archived')) out.archived = C.bool(fields.archived);
      rules(add, out, was);
      return out;
    });
    t = withStatus(repo, m, actor, t, status).task;
    if (moving) return moveTo(repo, m, self, t, from, to, C.field(fields, 'move'), seen);
    if (fresh) {
      t.position = lastPosition(m, t.status);
      await repo.save([{ kind: 'task', id: t.id, folder: to, data: t }]);
      return repo.model.task.get(t.id);
    }
    return put(repo, self, t, seen);
  }

  // `self`, as `t`, from the folder `from` to `to`: what forbids it, then the question, then the workspace does it.
  async function moveTo(repo, m, self, t, from, to, agreed, seen) {
    onlyOne(m, self, 'moved', to);
    var there = (m.twins.get(self.id) || [])[0], other = there ? differing(self, there.data) : [];
    if (other.length) throw C.ServiceError("'" + self.title + "' is already in " + C.folderLabel(m, to) + ', as ' + there.path + ', and differs in: ' + other.join(', ') + '. Compare the two and remove one first.', { name: 'TaskError' });
    var users = to ? m.refs.tasksOfLink.list('task:' + self.id).filter(function (id) { return M.folderOf(m, 'task', id) !== to; }).map(function (id) { return m.task.get(id); }) : [];
    if (users.length) {
      throw C.ServiceError("'" + self.title + "' is linked from " + C.count(users.length, 'task', 'tasks') + ' outside ' + C.folderLabel(m, to) + ", so it can't be moved there. Remove the link first.", { name: 'InUse', blockers: users });
    }
    if (agreed !== to) {
      throw C.ServiceError("'" + self.title + "' would go from " + C.folderLabel(m, from) + ' to ' + C.folderLabel(m, to) + ': from then on ' +
        (to ? 'only who has that folder can open it' : 'everybody who has the data folder can open it') + '. The copies and old versions that the shared folder or other people keep of its file stay where they are. It is taken out of the calendar file kept in ' +
        C.folderLabel(m, from) + ', if there is one.',
        { name: 'Moving', move: { from: from, to: to } });
    }
    await repo.move({ id: self.id, from: from, to: to, data: t }, { seen: seen });
    await outOfCalendar(repo, m, from, self, 'was moved');
    return repo.model.task.get(self.id);
  }

  // Takes the task `self`, which is no longer in the folder `from`, out of the calendar file kept there: who reads it may
  // not be able to open the folder the task is in. Only its entries: made again, the file would need every task of the
  // folder to be understood, and what else it says is no business of this change. The task has moved whatever happens here.
  async function outOfCalendar(repo, m, from, self, done) {
    try { await repo.saveCalendar(function (text) { return I.without(text, self.id); }, null, from); } catch (e) {
      throw C.ServiceError("'" + self.title + "' " + done + ', but the calendar file kept in ' + C.folderLabel(m, from) + ' still has it: ' + (e && e.message ? e.message : String(e)) +
        ' Save that calendar again in Alerts, or delete the file.', { name: 'CalendarLeft' });
    }
  }

  // Moves a task to another folder, into a list of it or into none. `agreed`: the folder, once the person was asked.
  async function move_to_folder(repo, actor, id, folder, list, agreed, seen) {
    C.need(actor, 'editor');
    // without a folder it would be a save that only takes the task out of its list
    if (typeof folder !== 'string') throw C.ServiceError('That folder is not open, so nothing was saved.', { name: 'NotFound' });
    return save_task(repo, actor, id, { folder: folder, list: list === undefined ? null : list, move: agreed }, seen);
  }

  function twinOf(m, id, folder) { return (m.twins.get(id) || []).filter(function (x) { return x.folder === folder; })[0]; }

  // What names a pair of copies as the person was shown them: both, whole. It is compared, never read back.
  function printOf(a, b) { return JSON.stringify([a, b]); }

  // The copy of the task `id` in `folder`, for the page to show: {differs: [{field, shown, other}], print, whole}; not
  // `whole`: its file has something that is not understood, which no field shows. The fields
  // are those that differ, but for the list and the place on the board, which follow from the folder.
  function compare_copy(m, id, folder) {
    var self = m.task.get(id), copy = twinOf(m, id, folder);
    if (!self || !copy || !copy.data) return null;
    return { differs: differing(self, copy.data).map(function (k) { return { field: k, shown: self[k], other: copy.data[k] }; }), print: printOf(self, copy.data), whole: copy.whole };
  }

  // Removes the other copy of a task that is in two folders, in `folder`, when it says the same as the one shown. Of
  // two that differ it is removed only when `agreed` is the print of compare_copy for the two as they are now: the
  // person saw those fields and asked.
  async function remove_copy(repo, actor, id, folder, agreed) {
    C.need(actor, 'editor');
    await C.reread(repo);
    var m = repo.model, self = taskOf(repo, m, id);
    var copy = twinOf(m, self.id, folder);
    if (!copy) throw C.ServiceError("There is no other copy of '" + self.title + "' there any more.", { name: 'NotFound' });
    if (!copy.whole) throw C.ServiceError('Not all of ' + copy.path + ' is understood, and what is not would be lost with it, so it was not removed. Compare the two by hand, or fix that file first.', { name: 'TaskError' });
    // who reads the folder of the copy may not be able to open the one the task is in, as in moveTo
    var own = M.folderOf(m, 'task', self.id), users = own ? m.refs.tasksOfLink.list('task:' + self.id).filter(function (x) { return M.folderOf(m, 'task', x) === folder; }).map(function (x) { return m.task.get(x); }) : [];
    if (users.length) {
      throw C.ServiceError("The copy of '" + self.title + "' in " + C.folderLabel(m, folder) + ' is linked from ' + C.count(users.length, 'task', 'tasks') + " there, so it can't be removed. Remove the link first.", { name: 'InUse', blockers: users });
    }
    var other = differing(self, copy.data);
    if (other.length && agreed !== printOf(self, copy.data)) {
      throw C.ServiceError('The copy in ' + C.folderLabel(m, folder) + ", " + copy.path + ", is not the same as '" + self.title + "': it differs in " + other.join(', ') +
        (agreed ? '. The two changed since they were shown, so nothing was removed: look at them again.' : '. Look at what differs before removing it.'), { name: 'TaskError' });
    }
    await repo.save([{ kind: 'task', id: self.id, folder: folder, remove: true }]);
    await outOfCalendar(repo, m, folder, self, 'has no other copy now');
    return repo.model.task.get(self.id);
  }

  // A task from one line (domain/tasks/quick-add.js): {task, unknown, folder}, the last two for the page to say.
  // With restricted folders, also unavailable ones, a list that is not understood is a refusal: without it the task,
  // with a title meant for few, would be written in the base for everybody (TSK-0014).
  // @relation(TSK-0009, scope=function)
  async function quick_add(repo, actor, line) {
    C.need(actor, 'editor');
    var several = !!repo.folders && repo.folders().length > 0, m = repo.model;
    // the tags as typed: save_task spells them as the folder of the task does
    var q = Q.parse(several ? Object.assign({}, m, { tags: null }) : m, line, S.today(m, repo.instant())), fields = Object.assign({}, q);
    var lists = several ? q.unknown.filter(function (u) { return u.text.charAt(0) === '^'; }) : [];
    if (lists.length) {
      throw C.ServiceError('Nothing was added: ' + lists.map(function (u) { return "'" + u.text + "' " + u.why; }).join('; ') +
        ', and without it the task would be kept in ' + C.folderLabel(m, q.list ? M.folderOf(m, 'list', q.list) : '') + '. Correct the name, or write \\ before it to keep it as text.', { name: 'TaskError' });
    }
    // nor is a list guessed while those of a folder are not known: the one meant may be of that folder (Gate C)
    var away = several && q.list ? repo.folders().filter(function (f) { return !f.shown || m.blocked.has(M.pathOf(m, 'lists', f.key)); }) : [];
    if (away.length) {
      throw C.ServiceError('Nothing was added: the lists of ' + away.map(function (f) { return C.folderLabel({ labels: new Map([[f.key, f.label]]) }, f.key); }).join(', ') +
        " can't be read now, so the list named may be one of them, and the task would be kept in " + C.folderLabel(m, M.folderOf(m, 'list', q.list)) +
        '. Try again once ' + (away.length === 1 ? 'that folder' : 'those folders') + ' can be read, or add the task from its form.', { name: 'TaskError' });
    }
    delete fields.unknown;
    var task = await save_task(repo, actor, null, fields);
    return { task: task, unknown: q.unknown, folder: M.folderOf(repo.model, 'task', task.id) };
  }

  // The task of an action of the page, as the page showed it (`seen`, C.unchanged), or a refusal.
  // @relation(STO-0047, scope=function)
  function shownTask(repo, id, seen) {
    var t = taskOf(repo, repo.model, id);
    C.unchanged(repo, 'task', t.id, seen, "'" + t.title + "'");
    return t;
  }

  // Completes a task: {task, next, undo}. `next` is {due, skipped} when it repeats and moved on; `undo` is for
  // undo_complete, while the page is open. A task already done is refused: it was completed in another tab.
  // @relation(TSK-0011, scope=function)
  // @relation(REC-0004, scope=function)
  async function complete_task(repo, actor, id, seen) {
    C.need(actor, 'editor');
    var m = repo.model, self = shownTask(repo, id, seen);
    if (self.status === 'done') throw C.ServiceError("'" + self.title + "' is already done.", { name: 'TaskError' });
    var r = withStatus(repo, m, actor, self, 'done');
    var saved = await put(repo, self, r.task);
    return { task: saved, next: r.next, undo: undoOf(self, r.task) };
  }

  // What undo_complete needs: the file of the task as it was, and as the completion left it. Texts, read back as any
  // file of the folder is: the page keeps them, and what it gives back is written only to that task, and only when
  // the reader takes it whole. Its links are not looked at again: they are the ones the task had.
  function undoOf(before, after) { return { id: before.id, before: textOf(before), after: textOf(after) }; }

  // The task as it was before a completion, its checklist and dates included; refused when it changed since.
  // @relation(TSK-0011, scope=function)
  async function undo_complete(repo, actor, undo) {
    C.need(actor, 'editor');
    var self = taskOf(repo, repo.model, C.field(undo, 'id'));
    if (textOf(self) !== undo.after) throw C.ServiceError("'" + self.title + "' has changed since it was completed, so that can't be undone.", { name: 'TaskError' });
    var was = typeof undo.before === 'string' ? IO.parseFile(IO.pathOf('task', self.id), undo.before) : null;
    if (!was || was.blocked || !was.data) throw C.ServiceError("That can't be undone: how '" + self.title + "' was before is no longer known.", { name: 'TaskError' });
    return put(repo, self, was.data);
  }

  // Opens a task that is done again.
  // @relation(TSK-0011, scope=function)
  async function reopen_task(repo, actor, id, seen) {
    C.need(actor, 'editor');
    var self = shownTask(repo, id, seen);
    if (self.status !== 'done') throw C.ServiceError("'" + self.title + "' is not done.", { name: 'TaskError' });
    return put(repo, self, withStatus(repo, repo.model, actor, self, 'todo').task);
  }

  // Ticks one line of the checklist, or clears it.
  // @relation(TSK-0003, scope=function)
  async function check_item(repo, actor, id, item, done, seen) {
    C.need(actor, 'editor');
    var self = shownTask(repo, id, seen);
    if (!self.checklist.some(function (x) { return x.id === item; })) throw C.ServiceError('That line of the checklist no longer exists.', { name: 'NotFound' });
    return put(repo, self, Object.assign({}, self, { checklist: self.checklist.map(function (x) { return x.id === item ? Object.assign({}, x, { done: !!done }) : x; }) }));
  }

  // Moves a task on the board to the column `status`, before the task `before` or last when that is null or no longer
  // there: {task, next, undo}, `undo` when the move completed it. The place is said by a neighbour, not a number,
  // because the board may show only some tasks of a column. A repeating task moved to done goes to its next date, back
  // in "to do", where it keeps its position. The task is written first, then the neighbours that need a new position.
  // Those neighbours are written only to keep the order, so they are taken from the folder as it is now: what someone
  // changed in one meanwhile is kept, never asked about and never written over for a move (BRD-0003). The task moved is
  // still compared with what the page showed.
  // @relation(BRD-0002, scope=function)
  // @relation(BRD-0003, scope=function)
  // @relation(TSK-0011, scope=function)
  // @relation(STO-0020, scope=function)
  async function move_task(repo, actor, id, status, before, seen) {
    C.need(actor, 'editor');
    var m = repo.model, self = shownTask(repo, id, seen);
    if (IO.STATUSES.indexOf(status) < 0) throw C.ServiceError('That column does not exist.', { name: 'TaskError' });
    if (before === id) {
      if (status === self.status) return { task: self, next: null, undo: null };
      before = null; // dropped on itself in another column: last there
    }
    var p = placed(repo, m, actor, self, status, before);
    if (p.others.length) {
      m = await C.current(repo, [M.pathOf(m, 'task', id)]);
      self = taskOf(repo, m, id);
      p = placed(repo, m, actor, self, status, before);
    }
    var changes = (textOf(p.task) === textOf(self) ? [] : [p.task]).concat(p.others).map(change);
    if (changes.length) await repo.save(changes);
    var completed = status === 'done' && self.status !== 'done';
    return { task: repo.model.task.get(id), next: p.next, undo: completed ? undoOf(self, p.task) : null };
  }

  // `self` in the column `status` before the task `before`: {task, next, others}, the last the neighbours that need a
  // new position, in the order to write them: those that go down (and those that had no position) from the first,
  // then those that go up from the last. So, whichever write fails, the neighbours written never pass one that is
  // not, and the tasks nobody moved keep their order (STO-0020).
  function placed(repo, m, actor, self, status, before) {
    var r = withStatus(repo, m, actor, self, status), t = r.task, down = [], up = [];
    if (!r.next) {
      var column = m.tasks.filter(function (x) { return x.status === status && !x.archived && x !== self; }).sort(B.compare);
      var index = column.map(function (x) { return x.id; }).indexOf(before);
      B.move(m, self.id, status, index < 0 ? column.length : index).changes.forEach(function (c) {
        var was = m.task.get(c.id);
        if (c.id === self.id) t = Object.assign({}, t, { position: c.position });
        else (was.position === null || c.position < was.position ? down : up).push(Object.assign({}, was, { position: c.position }));
      });
    }
    return { task: t, next: r.next, others: down.concat(up.reverse()) };
  }

  // Moves a task to another day of the calendar.
  // @relation(CAL-0002, scope=function)
  async function move_to_day(repo, actor, id, day, seen) {
    C.need(actor, 'editor');
    var self = shownTask(repo, id, seen);
    if (!U.isDate(day)) throw C.ServiceError(C.MESSAGES.date, { name: 'TaskError' });
    var t = Object.assign({}, self, K.moveTo(self, day) || {});
    C.form(function (add) { rules(add, t, self); });
    return put(repo, self, t);
  }

  // Deletes a task, unless another links to it. A file that is not understood does not hold it back, as it would a list
  // or a person: a link to a task that is gone is only a warning.
  // @relation(TSK-0012, scope=function)
  // @relation(STO-0030, scope=function)
  async function delete_task(repo, actor, id, seen) {
    C.need(actor, 'editor');
    await C.reread(repo);
    var m = repo.model, self = shownTask(repo, id, seen);
    onlyOne(m, self, 'deleted'); // the other copy would come back in its place
    var users = m.refs.tasksOfLink.list('task:' + self.id).map(function (t) { return m.task.get(t); });
    if (users.length) {
      throw C.ServiceError("'" + self.title + "' is linked from " + C.count(users.length, 'task', 'tasks') + ", so it can't be deleted. Remove the link first, or archive this task.",
        { name: 'InUse', blockers: users });
    }
    await repo.save([{ kind: 'task', id: self.id, remove: true }]);
  }

  return { save_task: save_task, move_to_folder: move_to_folder, remove_copy: remove_copy, quick_add: quick_add, complete_task: complete_task, undo_complete: undo_complete, reopen_task: reopen_task,
    check_item: check_item, move_task: move_task, move_to_day: move_to_day, delete_task: delete_task, compare_copy: compare_copy };
});
