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
 */
// @relation(TOD-0005, scope=file)
// @relation(TOD-0006, scope=file)
// @relation(TOD-0009, scope=file)
// @relation(TOD-0010, scope=file)
// @relation(TOD-0011, scope=file)
// @relation(TOD-0014, scope=file)
// @relation(JTD-0007, scope=file)
// @relation(SEC-0004, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var CM = root.CM || {};
  var api = factory(node ? require('../html.js') : CM.html, node ? require('../router.js') : CM.router,
    node ? require('../table.js') : CM.table, node ? require('../../domain/list-sorting.js') : CM.listSorting,
    node ? require('../../domain/todos.js') : CM.todos, node ? require('../../services/todos.js') : CM.services.todos,
    node ? require('../../services/contracts.js') : CM.services.contracts, node ? require('../../services/tenders.js') : CM.services.tenders);
  if (node) module.exports = api;
  else {
    var pages = (root.CM = root.CM || {}).pages = root.CM.pages || {};
    pages['todos:list'] = api.list;
  }
})(typeof self !== 'undefined' ? self : globalThis, function (H, R, T, LS, TD, TS, CS, TNS) {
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
    return html`<div class="page-head">
  <h1>Todos</h1>
</div>
<p class="muted">A todo is a journal entry of a contract or a tender: write it with <em>+</em> and tick <em>This is a todo</em>.</p>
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

  return { SHOWS: SHOWS, listData: listData, list: list };
});
