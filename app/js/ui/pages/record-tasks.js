/*
 * What the pages of contracts, tenders, suppliers and scopes show of the tasks, where tasks are on (T5); without them
 * each of these gives nothing, and those pages are as they were:
 *   section(ctx, kind, record)      the Tasks block of a contract or a tender
 *   actions                         its tick
 *   question(ctx, kind, id, text)   the question before a delete, with how many tasks link to the record
 *   fields(ctx), side(ctx)          "Also add a task" of a new journal entry, and what services/todo-tasks.js needs for it
 *   away(ctx)                       the tasks are in a folder that is not open now: what to say
 * A task and its tick are drawn and saved by the code of the pages of tasks (task-views.js), given the side of the tasks
 * (ctx.tasks.context), which may be another folder.
 */
// @relation(INT-0011, scope=file)
// @relation(INT-0012, scope=file)
// @relation(INT-0013, scope=file)
// @relation(SEC-0004, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports, CM = root.CM || {}, TABS = root.TABS || {};
  var api = factory(node ? require('../html.js') : CM.html, node ? require('../router.js') : CM.router, node ? require('../../services/common.js') : CM.services.common,
    node ? require('../../services/todo-tasks.js') : CM.services.todoTasks, node ? require('./task-views.js') : TABS.taskViews,
    node ? require('../../domain/tasks/filters.js') : TABS.taskFilters, node ? require('../../domain/tasks/status.js') : TABS.taskStatus,
    node ? require('../../domain/names.js') : CM.names, root);
  if (node) module.exports = api;
  else (CM.parts = CM.parts || {}).recordTasks = api;
})(typeof self !== 'undefined' ? self : globalThis, function (H, R, C, TT, TV, F, S, N, root) {
  'use strict';

  var html = H.html;
  var DONE_SHOWN = 5; // of the tasks completed; the others are one click away

  // The tasks when they are on and their folder is open, else null.
  function open(ctx) { return ctx.tasks && ctx.tasks.connected ? ctx.tasks : null; }

  function away(ctx) {
    return ctx.tasks && !ctx.tasks.connected ? html`<p class="muted">The tasks are kept in the folder “${ctx.tasks.name}”, which is not connected now. <button type="button" class="link" data-action="reconnect-tasks">Reconnect the tasks folder</button></p>` : '';
  }

  // The tasks that link to the record: those to be done by their day, then the last completed. The archived are left out.
  // @relation(INT-0012, scope=function)
  function section(ctx, kind, rec) {
    if (!ctx.tasks) return '';
    var t = open(ctx), link = kind + ':' + rec.id;
    if (!t) return html`<h2>Tasks</h2>
${away(ctx)}

`;
    var of = TT.tasksOf(t.model, kind, rec.id).filter(function (x) { return !x.archived; });
    var todo = F.sort(of.filter(S.isOpen), 'due'), done = F.sort(of.filter(function (x) { return !S.isOpen(x); }), 'done');
    var more = done.length - DONE_SHOWN;
    return html`<div class="page-head record-tasks" id="record-tasks">
  <h2>Tasks <span class="muted">(${todo.length} open)</span></h2>
  <span class="actions-row">${t.can.edit ? html`<a class="button" href="${R.href('tasks:create', {}, { link: link })}">+ Task</a>` : ''}
    ${of.length ? html`<a href="${R.href('tasks:list', {}, { link: link })}">All</a>` : ''}</span>
</div>
${TV.table(t.context(), todo.concat(done.slice(0, DONE_SHOWN)), 'No task links to this ' + kind + '.')}
${more > 0 ? html`<p class="muted">And ${more} more completed.</p>` : ''}

`;
  }

  // The tasks came to be those of another folder after the page was drawn (INT-0007): what it shows of them, and the ids
  // of its people, are of the other one. True, with a message and the page drawn again.
  var MOVED = 'The tasks are now kept in another folder than the one this page was drawn from, so nothing was saved.';
  function moved(ctx) {
    if (!ctx.sameTasks || ctx.sameTasks()) return false;
    ctx.say(MOVED, 'error');
    ctx.render();
    return true;
  }
  // The same for the form of a journal entry with a task: under its field, and the assignee is to be chosen again.
  // @relation(INT-0011, scope=function)
  function movedForm(ctx, values) {
    if (!values.task || !ctx.sameTasks || ctx.sameTasks()) return;
    values.assignee = '';
    throw C.formError({ task: ['The tasks are now kept in another folder than the one this form was drawn from, so nothing was saved: choose the assignee again.'] });
  }

  // The tick: as in the lists of tasks, with Undo. The Journal stays as it was, open or closed.
  // @relation(INT-0012, scope=function)
  var actions = {
    toggle: function (ctx, el) {
      if (moved(ctx) || !open(ctx)) return undefined;
      var there = ctx.tasks.context(), done = there.done, JP = root.CM && root.CM.parts ? root.CM.parts.journalPage : null;
      if (JP) there.done = function (text, hash, tag, button) { return JP.keepOpen(ctx, function () { return done(text, hash, tag, button); }); };
      return TV.toggle(there, el);
    }
  };

  // @relation(INT-0013, scope=function)
  function question(ctx, kind, id, text) {
    var t = open(ctx), n = t && id ? TT.tasksOf(t.model, kind, id).length : 0;
    return n ? text + ' ' + (n === 1 ? '1 task links to it: it stays, and its link will no longer open anything.' : n + ' tasks link to it: they stay, and their links will no longer open anything.') : text;
  }

  // What a new journal entry needs to add a task: null when none can be added (tasks off or away, or a viewer of them).
  function side(ctx, repo) {
    var t = open(ctx);
    return t && t.can.edit ? { repo: t.same && repo ? repo : t.repo, actor: t.actor, same: t.same } : null;
  }

  // @relation(INT-0011, scope=function)
  function fields(ctx) {
    var t = open(ctx);
    if (!t || !t.can.edit) return [];
    var people = t.model.people.slice().sort(function (a, b) { return N.compare_lower_icu(a.ref, b.ref); }).map(function (p) { return { value: p.id, label: TV.personName(t.model, p.id) }; });
    return [{ name: 'task', label: 'Also add a task', type: 'checkbox', help: 'With this description, linked to this record' },
      { name: 'assignee', label: 'Assignee', type: 'select', options: people, help: 'Who shall do the task' },
      { name: 'task_due', label: 'Due', type: 'dateinput', help: 'The day the task is due' }];
  }

  return { section: section, actions: actions, question: question, fields: fields, side: side, away: away, moved: moved, movedForm: movedForm };
});
