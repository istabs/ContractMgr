/*
 * Tasks in place of todos, where tasks are on (T5): the todos still in the journals moved to tasks, and a journal entry
 * written together with a task. The two are in files of their own, which may be in two folders (INT-0007), and nothing
 * writes both at once: the task is always written first, so that what stops between the two leaves something to be done
 * twice in sight, never one lost.
 *
 *   plan(m, there, same)      the todos of the contracts' model `m`, as they would be moved to the tasks' model `there`
 *   mark(row)                 what the page showed of one, for move to know whether it is still so
 *   move(repo, actor, side, keys, shown)   moves those: {moved, failed, left, gone}
 *   add_entry(kind, repo, actor, id, fields, opts, side)   a new journal entry, with a task when fields.task: {entry, task}
 *   tasksOf(there, kind, id)  the tasks that link to a record
 * `side`: {repo, actor, same}, where the tasks are and who the person is there.
 */
// @relation(INT-0010, scope=file)
// @relation(INT-0011, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports, CM = root.CM || {};
  var api = factory(node ? require('../util.js') : CM.util, node ? require('../toml-io.js') : CM.tomlIo, node ? require('./common.js') : CM.services.common,
    node ? require('./journal.js') : CM.services.journal, node ? require('./contracts.js') : CM.services.contracts,
    node ? require('./tenders.js') : CM.services.tenders, node ? require('./todos.js') : CM.services.todos, node ? require('./tasks.js') : root.TABS.services.tasks,
    node ? require('../domain/journal-links.js') : CM.journalLinks, node ? require('./settings.js') : CM.services.settings);
  if (node) module.exports = api;
  else CM.services.todoTasks = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, IO, C, JR, CS, TS, TD, V, J, SET) {
  'use strict';

  var SERVICES = { contract: CS, tender: TS };

  /* ---------- the side of the tasks ---------- */

  // Asked after the data folder was read again: `side` is where the tasks were when the page was drawn, and tasks/ may
  // have come to the data folder since, or gone from it (INT-0007). What is written then would be in the wrong folder.
  // @relation(INT-0010, scope=function)
  // @relation(INT-0011, scope=function)
  function sideChanged(repo, side) { return SET.tasks_on(repo) !== !!side.same; }

  // Before the first of two writes, as the second would be refused.
  function writable(repo) {
    if (repo.readOnly) throw C.ServiceError('The ' + (repo.storage.what || 'data folder') + ' is open for reading only, so nothing was saved.', { name: 'ReadOnly' });
  }

  /* ---------- the todos as tasks ---------- */

  // 16 characters that stand for a text: two sums of 32 bits (FNV-1a). Not a secret, nor trusted: what is found under the
  // id made of it is looked at.
  function digest(text) {
    return [0x811c9dc5, 0x1000193].map(function (h) {
      for (var i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
      return ('0000000' + h.toString(16)).slice(-8);
    }).join('');
  }

  // The ids a todo's task may have, in order of preference: made of the entry's id, so that moving it again finds the task
  // of the first time. The second is for an id too long, or that another contract gives to an entry of its own.
  // @relation(INT-0010, scope=function)
  function idsOf(kind, rec, entry) {
    var head = 'todo-' + kind.charAt(0) + '-';
    return [head + entry.id, head + digest(rec.id + ':' + entry.id)].filter(U.isId);
  }

  // The links of the task: the contract, or every tender the entry is shared with, also one whose file is not there now.
  function linksOf(kind, rec, entry) {
    return Array.from(new Set([rec.id].concat(kind === 'tender' ? entry.also : []))).map(function (id) { return kind + ':' + id; });
  }

  // {title, notes} of the task of a description. A title shows no links: they are written in it as words, and the
  // description as it was goes to the notes, where they are links. A contract and a person are named in a link by their
  // number and reference, which are words already.
  // @relation(INT-0010, scope=function)
  function wordsOf(m, description) {
    var text = U.collapse(String(description || '').replace(/\u0000/g, ''));
    var name = function (kind, key) {
      if (kind === 'report') return Object.prototype.hasOwnProperty.call(J.REPORTS, key) ? J.REPORTS[key] : '';
      var r = kind === 'tender' || kind === 'supplier' || kind === 'scope' ? m[kind].get(key) : null;
      return r ? (kind === 'tender' ? J.tender_title(r) : r.name) : '';
    };
    var title = U.collapse(J.plain_text(text, name));
    if (U.charLength(title) > JR.DESCRIPTION_MAX) title = U.collapse(J.plain_text(text, function () { return ''; })); // shorter than the text
    var letters = Array.from(title); // a description written by hand may be longer than a title may be
    if (letters.length > JR.DESCRIPTION_MAX) title = letters.slice(0, JR.DESCRIPTION_MAX - 1).join('') + '…';
    return { title: title || '(todo without a description)', notes: title === text ? '' : text };
  }

  // Every todo, as services/todos.js lists them: {key, kind, record, entry, title, notes, due, done, owner, assignee, id, task,
  // differs, problem}. `record`: the contract, or the tender whose file has the entry. `assignee`: the owner as a person of the tasks, null for none
  // or for one who is not there (`owner` is then not empty, and `named`: the notes say who it was). `task`: the one it was already moved to, when only its entry
  // was left to write, with what it `differs` in. `problem`: why it can't be moved now, or ''.
  // @relation(INT-0010, scope=function)
  function plan(m, there, same) {
    return TD.todo_rows(m, null, 'all').map(function (r) {
      var kind = r.contract ? 'contract' : 'tender', e = r.entry;
      var rec = r.contract || m.tender.get(m.refs.tendersOfEntry.get(e.id)[0]), links = linksOf(kind, rec, e);
      var words = wordsOf(m, e.description);
      var row = { key: kind + ':' + rec.id + ':' + e.id, kind: kind, record: rec, shown: r.contract || r.tender, source: r.source_name, entry: e, title: words.title, notes: words.notes,
        due: e.due || null, done: !!e.done_at, owner: r.owner || e.owner || '', assignee: C.personThere(m, e.owner, there, same),
        id: null, task: null, differs: [], links: links, problem: '' };
      row.named = !!r.owner && !row.assignee;
      if (row.named) row.notes += (row.notes ? '\n\n' : '') + 'Owner: ' + r.owner;
      // its own task, under either id, before an id that is free: the first may have become free since
      var ids = idsOf(kind, rec, e), own = ids.filter(function (id) {
        var t = there.task.get(id);
        return t && links.some(function (l) { return t.links.indexOf(l) >= 0; });
      });
      own.concat(ids).some(function (id) {
        var path = IO.pathOf('task', id), t = there.task.get(id);
        if (there.unread.has(path) || (t && there.blocked.has(path))) { row.id = id; row.problem = path + ' is there and is not fully understood. Fix or remove that file first.'; return true; }
        if (t && !links.some(function (l) { return t.links.indexOf(l) >= 0; })) return false; // of another record
        row.id = id;
        row.task = t || null;
        return true;
      });
      if (!row.id) row.problem = 'Tasks of other records have the ids this todo would give its task.';
      if (m.blocked.has(IO.pathOf(kind, rec.id))) row.problem = IO.pathOf(kind, rec.id) + ' is not fully understood, so it can’t be written. Fix that file first.';
      if (row.task) {
        if (row.task.title !== row.title) row.differs.push('title');
        if ((row.task.due || null) !== row.due) row.differs.push('due date');
        if ((row.task.status === 'done') !== row.done) row.differs.push('state');
        if ((row.task.assignee || null) !== row.assignee) row.differs.push('assignee');
        if ((row.task.notes || '') !== row.notes) row.differs.push('notes');
        if (row.task.archived) row.differs.push('archived');
      }
      return row;
    });
  }

  // What moving the row does, as the page says it: a new task, or none as this one is there, with what it differs in.
  // @relation(INT-0010, scope=function)
  function mark(row) { return row.task ? 'task ' + row.id + ' ' + row.differs.join(',') : 'new'; }

  // The task a todo becomes: every field of a task, those a todo has filled in.
  // @relation(INT-0010, scope=function)
  function taskFrom(row, m, there, same) {
    var e = row.entry, t = { id: row.id };
    IO.SCHEMAS.task.top.forEach(function (f) { t[f.name] = IO.emptyOf(f); });
    IO.SCHEMAS.task.arrays.forEach(function (a) { t[a.name] = []; });
    return Object.assign(t, { title: row.title, notes: row.notes, status: row.done ? 'done' : 'todo', due: row.due, assignee: row.assignee, links: row.links,
      created_at: e.created_at || null, created_by: C.personThere(m, e.author, there, same), done_at: e.done_at || null });
  }

  // The file of the record with the entry as a note (JTD-0003: a note has no owner, due date or completion).
  function noted(row) {
    return { kind: row.kind, id: row.record.id, data: Object.assign({}, row.record, { journal: row.record.journal.map(function (e) {
      return e === row.entry ? JR.applyTodo(Object.assign({}, e), { todo: false }) : e;
    }) }) };
  }

  function reason(e) { return String(e && e.message ? e.message : e); }

  // What the folder of the tasks refuses, when it is another: said as what it is, and never as a conflict of the data
  // folder, which the page would offer to write over.
  // @relation(INT-0009, scope=function)
  async function onSide(side, fn, head, maybe) {
    try { return await fn(); } catch (e) {
      if (side.same || !e || e.name !== 'RepoError') throw e;
      // a write that failed or did not answer in time may still have arrived (tasks-folder.js answering)
      throw C.ServiceError((maybe && e.code === 'write' ? maybe : head) + reason(e), { name: 'TasksFolder' });
    }
  }

  // Moves the todos named by `keys` (of plan), one after the other: the task, then the entry as a note. In one folder the
  // two are one save, which writes nothing when either file was changed meanwhile. It stops at the first that fails, or
  // that is no longer as `shown` says ({key: its mark}, for those the page had).
  // Moving again finishes one that stopped between the two. {moved: [rows], failed: null or {row, message, half}, left:
  // how many were not tried, gone: how many were no longer todos}. `half`: its task is written and its entry is not.
  // @relation(INT-0010, scope=function)
  // @relation(STO-0020, scope=function)
  async function move(repo, actor, side, keys, shown) {
    C.need(actor, 'admin');
    C.need(side.actor, 'editor');
    writable(repo);
    writable(side.repo);
    await C.reread(repo);
    if (sideChanged(repo, side)) throw C.ServiceError('The tasks are now kept in another folder than the one this page was drawn from, so nothing was moved.', { name: 'SideChanged' });
    if (!side.same) await onSide(side, function () { return C.reread(side.repo); }, 'Nothing was moved. ');
    var out = { moved: [], failed: null, left: 0, gone: 0 }, todo = Array.from(new Set(keys));
    for (var i = 0; i < todo.length; i++) {
      var row = plan(repo.model, side.repo.model, side.same).filter(function (r) { return r.key === todo[i]; })[0], changed = false;
      if (!row) { out.gone++; continue; }
      try {
        if (row.problem) throw C.ServiceError(row.problem, { name: 'Unreadable' });
        if (shown && shown[row.key] !== mark(row)) { changed = true; throw C.ServiceError('Its task changed since the page was drawn: look at it again before moving it.', { name: 'Changed' }); }
        var task = row.task ? [] : [{ kind: 'task', id: row.id, data: taskFrom(row, repo.model, side.repo.model, side.same) }];
        if (side.same) await repo.save(task.concat([noted(row)]));
        else {
          if (task.length) await side.repo.save(task);
          await repo.save([noted(row)]);
        }
        out.moved.push(row);
      } catch (e) {
        out.failed = { row: row, message: reason(e), half: !changed && (!!row.task || side.repo.model.task.has(row.id)) };
        out.left = todo.length - i - 1;
        break;
      }
    }
    return out;
  }

  /* ---------- a journal entry with a task ---------- */

  // The errors of the entry's own form, or none.
  function errorsOf(check) {
    try { check(); return {}; } catch (e) {
      if (e && e.name === 'FormError') return Object.assign({}, e.errors);
      throw e;
    }
  }

  // A new journal entry of a contract or a tender (add_journal_entry of its service), and before it, when `fields.task` is
  // ticked, a task: its title is the description, it links to the record (to every tender of an entry common to the
  // lots), `fields.assignee` is a person of the tasks and `fields.task_due` its day. `side` null: no task can be added.
  // Both are checked before anything is written. An entry that then can't be written takes the task back, so that saving
  // again does not give two.
  // @relation(INT-0011, scope=function)
  async function add_entry(kind, repo, actor, id, fields, opts, side) {
    var svc = SERVICES[kind];
    C.need(actor, 'editor');
    if (!side) return { entry: await svc.add_journal_entry(repo, actor, id, fields, opts), task: null };
    var m = repo.model, rec = m[kind].get(id), wanted = C.bool(C.field(fields, 'task')), v = null;
    if (!rec) throw C.ServiceError('That ' + kind + ' no longer exists.', { name: 'NotFound' });
    if (wanted) C.need(side.actor, 'editor');
    var errors = errorsOf(function () { v = JR.entryForm(m, fields, opts && opts.modal ? C.today(repo) : undefined); });
    var due = null, assignee = null;
    Object.assign(errors, errorsOf(function () {
      C.form(function (add) {
        due = C.date(add, 'task_due', C.field(fields, 'task_due'));
        assignee = C.choice(add, 'assignee', C.field(fields, 'assignee'), function (x) { return side.repo.model.person.has(x); });
        if (!wanted && (C.field(fields, 'assignee') || C.field(fields, 'task_due'))) add('task', ["Tick 'Also add a task' to give an assignee or a due date, or clear them."]);
      });
    }));
    if (Object.keys(errors).length) throw C.formError(errors);
    if (!wanted) return { entry: await svc.add_journal_entry(repo, actor, id, fields, opts), task: null };
    writable(repo);
    m = await C.current(repo, [IO.pathOf(kind, id)]);
    if (sideChanged(repo, side)) throw C.formError({ task: ['The tasks are now kept in another folder than the one this form was drawn from, so nothing was saved: choose the assignee again.'] });

    var lots = kind === 'tender' && C.bool(C.field(fields, 'common')) ? m.refs.lots.list(id) : [];
    var words = wordsOf(m, v.description);
    var task = await onSide(side, function () {
      return V.save_task(side.repo, side.actor, null, { title: words.title, notes: words.notes, assignee: assignee, due: due, links: linksOf(kind, rec, { also: lots }) });
    }, 'Neither the task nor the journal entry was added. ', 'The journal entry was not added, and the task may have been: look at the tasks before saving again. ');
    try {
      return { entry: await svc.add_journal_entry(repo, actor, id, fields, opts), task: task };
    } catch (e) {
      try { await side.repo.save([{ kind: 'task', id: task.id, remove: true }]); } catch (x) {
        throw C.ServiceError("The task '" + task.title + "' was added, but the journal entry was not: " + reason(e) + ' Before saving again, untick ‘Also add a task’.', { name: 'HalfAdded' });
      }
      throw e;
    }
  }

  // The tasks of the model that link to a record, archived and done ones too.
  // @relation(INT-0012, scope=function)
  function tasksOf(there, kind, id) { return there.refs.tasksOfLink.list(kind + ':' + id).map(function (x) { return there.task.get(x); }); }

  return { plan: plan, mark: mark, move: move, add_entry: add_entry, tasksOf: tasksOf, idsOf: idsOf };
});
