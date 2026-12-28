/*
 * The Todos page (M6c): the original's todos/views.py todo_list, drawn as todos/list.html. A todo is a journal entry
 * of a contract or a tender (JTD-0001); this page reads them all (services/todos.js) and completes or reopens one
 * through the journal service of its record (JTD-0004), as the original's form posts to journal-done. The number of
 * open todos in the menubar is the shell's (main.js paintBar, services/todos.counts), drawn again after every change
 * and every refresh.
 *
 *   SHOWS                       the filters: open (the default), overdue, done, all
 *   listData(m, route, today)   {show, keys, rows, columns, clearSort}: the rows of the filter, sorted as asked
 *                               (default: due date, earliest first, none last: TOD-0010)
 *   list                        the page todos:list
 *   move                        the page todos:move: where tasks are on, the todos to be made tasks, one by one ticked
 *                               (services/todo-tasks.js)
 * Where tasks are on, the list is of the todos written before, and leads to the tasks (INT-0010).
 */
// @relation(TOD-0005, scope=file)
// @relation(TOD-0006, scope=file)
// @relation(TOD-0009, scope=file)
// @relation(TOD-0010, scope=file)
// @relation(TOD-0014, scope=file)
// @relation(JTD-0007, scope=file)
// @relation(INT-0010, scope=file)
// @relation(SEC-0004, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var CM = root.CM || {};
  var api = factory(node ? require('../html.js') : CM.html, node ? require('../router.js') : CM.router,
    node ? require('../table.js') : CM.table, node ? require('../../domain/list-sorting.js') : CM.listSorting,
    node ? require('../../domain/todos.js') : CM.todos, node ? require('../../services/todos.js') : CM.services.todos,
    node ? require('../../services/contracts.js') : CM.services.contracts, node ? require('../../services/tenders.js') : CM.services.tenders,
    node ? require('../../services/todo-tasks.js') : CM.services.todoTasks, node ? require('./record-tasks.js') : CM.parts.recordTasks, node ? require('./shell-pages.js') : CM.pages);
  if (node) module.exports = api;
  else {
    var pages = (root.CM = root.CM || {}).pages = root.CM.pages || {};
    pages['todos:list'] = api.list;
    pages['todos:move'] = api.move;
  }
})(typeof self !== 'undefined' ? self : globalThis, function (H, R, T, LS, TD, TS, CS, TNS, TT, TK, P) {
  'use strict';

  var html = H.html, attr = H.attr;
  var SHOWS = [['open', 'Open'], ['overdue', 'Overdue'], ['done', 'Done'], ['all', 'All']];
  var NUMERIC = [];

  // todo_list: the filter (an unknown one is "open"), the sort of the address or the default, the headers.
  // @relation(TOD-0009, scope=function)
  // @relation(TOD-0010, scope=function)
  function listData(m, route, today) {
    var show = R.get(route.query, 'show');
    if (!SHOWS.some(function (s) { return s[0] === show; })) show = 'open';
    var parsed = LS.parse_sort(R.get(route.query, 'sort'), TD.COLUMNS);
    var keys = parsed.length ? parsed : TD.DEFAULT;
    var rows = TD.sort_rows(TS.todo_rows(m, today, show), keys);
    var h = T.headers(route, parsed, TD.COLUMNS, NUMERIC);
    return { show: show, keys: keys, rows: rows, columns: h[0], clearSort: h[1] };
  }

  // todos/list.html
  // @relation(TOD-0009, scope=function)
  // @relation(TOD-0005, scope=function)
  // @relation(TOD-0006, scope=function)
  // @relation(TOD-0014, scope=function)
  function render(ctx) {
    var d = listData(ctx.model, ctx.route, ctx.today ? ctx.today() : null);
    var row = function (t) {
      var kind = t.contract ? 'contracts' : 'tenders', rec = t.contract || t.tender;
      return html`<tr class="todo-${t.status}">
      <td class="nowrap">${t.date}</td>
      <td>${t.title}</td>
      <td>${t.owner}</td>
      <td>${t.due || ''}</td>
      <td>${t.contract ? html`<a href="${R.href('contracts:detail', { id: t.contract.id })}">Contract ${t.source_name}</a>` : ''}${t.tender ? html`<a href="${R.href('tenders:detail', { id: t.tender.id })}">Tender ${t.source_name}</a>` : ''}</td>
      <td><span class="badge${t.status === 'overdue' ? ' planned' : t.status === 'done' ? ' closed' : ''}">${t.status.charAt(0).toUpperCase() + t.status.slice(1)}</span></td>
      ${ctx.can.edit ? html`<td class="row-actions">
        <form method="post" class="inline" data-form="todo-done"><input type="hidden" name="kind" value="${kind}"><input type="hidden" name="record" value="${rec.id}"><input type="hidden" name="entry" value="${t.entry.id}"><input type="hidden" name="done" value="${t.done ? '0' : '1'}"><button type="submit" class="link">${t.done ? 'Reopen' : 'Done'}</button></form>
        <a href="${R.href(kind + ':journal-edit', { id: rec.id, entry: t.entry.id })}">Edit</a>
      </td>` : ''}
    </tr>`;
    };
    if (ctx.tasks && !TS.todo_rows(ctx.model, null, 'all').length) {
      return html`<div class="page-head">
  <h1>Todos</h1>
</div>
<p>There are no todos in the journals: what is to be done is kept as <a href="${R.href('today')}">tasks</a>.</p>`;
    }
    return html`<div class="page-head">
  <h1>Todos</h1>${ctx.tasks && ctx.can.admin ? html`
  <a class="button" href="${R.href('todos:move')}">Move todos to tasks…</a>` : ''}
</div>
${ctx.tasks ? html`<p class="muted">The todos written in the journals before. What is to be done is now kept as <a href="${R.href('today')}">tasks</a>.</p>`
    : html`<p class="muted">A todo is a journal entry of a contract or a tender: write it with <em>+</em> and tick <em>This is a todo</em>.</p>`}
<p class="todo-filter">${SHOWS.map(function (s) {
    return html`<a class="badge${s[0] === d.show ? ' open' : ''}" href="${R.href('todos:list', {}, { show: s[0] })}"${attr('aria-current', s[0] === d.show && 'true')}>${s[1]}</a> `;
  })}</p>
${d.clearSort ? html`<p class="muted"><a href="${d.clearSort}">Clear sort</a></p>` : ''}
${d.rows.length ? html`<table class="data todos">
  <thead><tr>
    ${d.columns.map(T.sortHeader)}
    ${ctx.can.edit ? html`<th></th>` : ''}
  </tr></thead>
  <tbody>
  ${d.rows.map(row)}
  </tbody>
</table>` : html`<p class="muted">Nothing here.</p>`}`;
  }

  // Done / Reopen: the journal service of the todo's record (JTD-0004), no message of its own, the list drawn again
  // (with the menubar's number).
  // @relation(TOD-0005, scope=function)
  async function done(ctx, values) {
    var svc = values.kind === 'tenders' ? TNS : values.kind === 'contracts' ? CS : null;
    if (!svc) return;
    if (await ctx.run(function (repo) { return svc.complete_journal_todo(repo, ctx.actor, values.record, values.entry, values.done === '1'); })) ctx.done(null, null);
  }

  var list = {
    title: function () { return 'Todos'; },
    render: render,
    forms: { 'todo-done': done }
  };

  /* ---------------- move todos to tasks ---------------- */

  var PICK = 'pick:'; // the name of the box of a todo, followed by its key

  // ", which differs in its title, notes and is archived": what the task already there has of its own.
  function differing(r) {
    var its = r.differs.filter(function (d) { return d !== 'archived'; });
    var says = (its.length ? ['differs in its ' + its.join(', ')] : []).concat(its.length < r.differs.length ? ['is archived'] : []);
    return says.length ? ', which ' + says.join(' and ') : '';
  }

  // Every todo with what it becomes, ticked unless its task is already there and says something else.
  // @relation(INT-0010, scope=function)
  function renderMove(ctx) {
    if (!ctx.tasks) return P.notfound.render(ctx);
    if (!ctx.can.admin) return P.forbidden.render(ctx);
    var head = html`<p><a data-back href="${R.href('todos:list')}">‹ Back</a></p>
<h1>Move todos to tasks</h1>
`;
    if (!ctx.tasks.connected) return html`${head}${TK.away(ctx)}`;
    if (!ctx.tasks.can.edit) return html`${head}<p class="msg error">Only an editor or an administrator of the tasks${ctx.tasks.same ? '' : html` (the folder “${ctx.tasks.name}”)`} can do this.</p>`;
    var rows = TT.plan(ctx.model, ctx.tasks.model, ctx.tasks.same);
    if (!rows.length) return html`${head}<p>There are no todos in the journals: nothing to move.</p>`;
    return html`${head}<p>Each todo ticked becomes a task linked to its contract or tender, with its owner as the assignee, its due date and whether it is done. The journal entry stays, as a note. There is no Undo.</p>
<form method="post" id="record-form" data-form="todos-move">
<table class="data todos">
  <thead><tr><th scope="col"><span class="sr">Move</span></th><th scope="col">To do</th><th scope="col">About</th><th scope="col">Assignee</th><th scope="col">Due</th><th scope="col">Status</th></tr></thead>
  <tbody>
  ${rows.map(function (r) {
    var there = r.assignee ? ctx.tasks.model.person.get(r.assignee) : null;
    return html`<tr>
    <td><input type="checkbox" name="${PICK + r.key}" id="${PICK + r.key}" value="${TT.mark(r)}"${attr('checked', !r.problem && !r.differs.length)}${attr('disabled', !!r.problem)} aria-label="${'Move ' + r.title}"></td>
    <td>${r.title}${r.problem ? html`<br><span class="field-error">${r.problem}</span>` : r.task ? html`<br><span class="muted">Already <a href="${R.href('tasks:detail', { id: r.task.id })}">a task</a>${differing(r)}: only its journal entry changes.</span>` : ''}</td>
    <td>${r.kind === 'contract' ? html`<a href="${R.href('contracts:detail', { id: r.shown.id })}">Contract ${r.source}</a>` : html`<a href="${R.href('tenders:detail', { id: r.shown.id })}">Tender ${r.source}</a>`}${r.links.length > 1 ? html` <span class="muted">and ${r.links.length - 1} more</span>` : ''}</td>
    <td>${there ? there.ref : r.owner ? html`— <span class="muted">(${r.owner} is not among the people of the tasks${r.named && !r.task ? ': the notes will name them' : ''})</span>` : '—'}</td>
    <td class="nowrap">${r.due || ''}</td>
    <td>${r.done ? 'Done' : 'To do'}</td>
  </tr>`;
  })}
  </tbody>
</table>
<p class="form-actions"><button type="submit">Move the ticked todos</button></p>
</form>`;
  }

  // What was moved, and what was not: a move that stopped names both, as what was moved is written.
  // @relation(INT-0010, scope=function)
  function movedText(r) {
    var n = r.moved.length, names = r.moved.map(function (x) { return "'" + x.title + "'"; });
    var text = n === 1 ? 'Moved 1 todo to tasks.' : 'Moved ' + n + ' todos to tasks.';
    if (r.gone) text += ' ' + (r.gone === 1 ? '1 was no longer a todo.' : r.gone + ' were no longer todos.');
    if (!r.failed) return text;
    return (n ? 'Moved ' + names.join(', ') + '. ' : 'No todo was moved. ') + "'" + r.failed.row.title + "' was not: " + r.failed.message +
      (r.failed.half ? ' Its task is written and its journal entry is still a todo: move it again to finish.' : '') +
      (r.left ? ' ' + (r.left === 1 ? '1 other was not tried.' : r.left + ' others were not tried.') : '');
  }

  // @relation(INT-0010, scope=function)
  async function moveTicked(ctx, values) {
    var keys = Object.keys(values).filter(function (k) { return k.indexOf(PICK) === 0 && values[k]; }).map(function (k) { return k.slice(PICK.length); });
    var shown = Object.create(null);
    keys.forEach(function (k) { shown[k] = values[PICK + k]; });
    if (TK.moved(ctx)) return;
    if (!keys.length) { ctx.say('Tick the todos to move.', 'info'); return; }
    var r = await ctx.run(function (repo) { return TT.move(repo, ctx.actor, TK.side(ctx, repo) || { repo: repo, actor: null, same: true }, keys, shown); });
    if (!r && ctx.sameTasks && !ctx.sameTasks()) { ctx.render(); return; } // it was only seen while saving, and is said
    if (r) ctx.done(movedText(r), null, r.failed ? 'error' : 'success');
  }

  var move = {
    title: function (ctx) { return !ctx.tasks ? P.notfound.title(ctx) : ctx.can.admin ? 'Move todos to tasks' : P.forbidden.title(ctx); },
    render: renderMove,
    forms: { 'todos-move': moveTicked }
  };

  return { SHOWS: SHOWS, listData: listData, list: list, move: move, movedText: movedText };
});
