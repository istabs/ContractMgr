/*
 * The board: a column for each status, its tasks in the order put by hand. A task is moved by dragging it, or with the
 * four arrows of its card, which also serve a touch screen. Filters as in the list of tasks, in the address.
 */
// @relation(BRD-0001, scope=file)
// @relation(BRD-0002, scope=file)
// @relation(BRD-0004, scope=file)
// @relation(BRD-0005, scope=file)
// @relation(UI-0005, scope=file)
// @relation(UI-0036, scope=file)
// @relation(SEC-0004, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../html.js') : root.TABS.html, node ? require('../detail-panel.js') : root.TABS.detailPanel,
    node ? require('../drag.js') : root.TABS.drag, node ? require('./task-views.js') : root.TABS.taskViews,
    node ? require('../../domain/tasks/board.js') : root.TABS.taskBoard, node ? require('../../toml-io.js') : root.TABS.tomlIo,
    node ? require('../../services/tasks.js') : root.TABS.services.tasks);
  if (node) module.exports = api;
  else ((root.TABS = root.TABS || {}).pages = root.TABS.pages || {}).board = api;
})(typeof self !== 'undefined' ? self : globalThis, function (H, DP, DRAG, TV, B, IO, V) {
  'use strict';

  var html = H.html, attr = H.attr;
  var SHOWN = 100; // cards of a column

  // [{status, all, shown, end}]: `end`, what a task put last goes before: the last card shown when there are more, so
  // that it does not go out of sight.
  function columnsOf(ctx) {
    return B.columns(TV.picked(ctx, TV.queryOf(ctx.route))).map(function (c) {
      var more = c.tasks.length > SHOWN;
      return { status: c.status, all: c.tasks, shown: c.tasks.slice(0, SHOWN), end: more ? c.tasks[SHOWN - 1].id : null };
    });
  }

  // Where each arrow takes the card `i` of the column `c`: {status, before} or null.
  // @relation(BRD-0004, scope=function)
  function step(columns, c, i, way) {
    var col = columns[c], to = way === 'left' ? columns[c - 1] : way === 'right' ? columns[c + 1] : null;
    if (way === 'left' || way === 'right') return to ? { status: to.status, before: to.end } : null;
    if (way === 'up') return i > 0 ? { status: col.status, before: col.all[i - 1].id } : null;
    if (way !== 'down' || i >= col.shown.length - 1) return null;
    return { status: col.status, before: col.all[i + 2] ? col.all[i + 2].id : null };
  }

  var SIGN = { left: '←', right: '→', up: '↑', down: '↓' };

  function card(ctx, columns, c, i) {
    var t = columns[c].shown[i], edit = ctx.canEdit(t), done = t.checklist.filter(function (x) { return x.done; }).length;
    var who = TV.personName(ctx.model, t.assignee);
    return html`<li class="card${t.status === 'done' ? ' is-done' : ''}"${attr('data-drag', edit && t.id)}${attr('draggable', edit && 'true')}>
  <div class="card-title">${TV.tick(ctx, t, 'done-')} <a data-detail draggable="false" id="card-${t.id}" href="${ctx.href('tasks:detail', { id: t.id })}">${t.title || '(no title)'}</a>${TV.folderBadge(ctx.model, 'task', t.id)}</div>
  <div class="card-facts">${t.priority !== 'none' ? html`<span class="badge priority-${t.priority}">${TV.PRIORITY[t.priority]}</span> ` : ''}${t.due ? html`<span>${TV.dueCell(ctx, t)}</span> ` : ''}${t.list ? html`<span>${TV.dot(ctx.model, t.list)}${TV.listName(ctx.model, t.list)}</span> ` : ''}${who ? html`<span>${who}</span> ` : ''}${t.checklist.length ? html`<span class="muted">${done}/${t.checklist.length}</span>` : ''}</div>
  ${edit ? html`<div class="card-moves" role="group" aria-label="Move ${t.title}">${['left', 'up', 'down', 'right'].map(function (way) {
      var to = step(columns, c, i, way);
      var label = 'Move ' + t.title + (way === 'up' || way === 'down' ? ' ' + way : to ? ' to ' + TV.STATUS[to.status] : ' ' + way);
      return html`<button type="button" id="${way}-${t.id}" data-action="move" data-way="${way}" data-id="${t.id}"${attr('disabled', !to)} aria-label="${label}">${SIGN[way]}</button>`;
    })}</div>` : ''}
</li>`;
  }

  function render(ctx) {
    var q = TV.queryOf(ctx.route), columns = columnsOf(ctx);
    return html`<div class="page-head"><h1>Board</h1><div class="actions-row">${DP.switchHtml()}</div></div>
${TV.quickAdd(ctx)}
<form class="filters" data-form="table-filter" role="search">
  ${TV.picks(ctx, q)}
  <button type="submit">Filter</button>
  <a href="${ctx.href('board')}">Clear</a>
</form>
${ctx.can.edit ? html`<button type="button" id="drop-move" data-action="drop" hidden></button>` : ''}
${DP.layout(html`<div class="board">${columns.map(function (c, n) {
      var more = c.all.length - c.shown.length;
      return html`<section class="column" aria-labelledby="column-${c.status}" data-drop="${c.status}" data-sorted${attr('data-end', c.end)}>
<h2 id="column-${c.status}">${TV.STATUS[c.status]} <span class="badge">${c.all.length}</span></h2>
${c.shown.length ? html`<ol class="cards">${c.shown.map(function (t, i) { return card(ctx, columns, n, i); })}</ol>` : html`<p class="muted">No tasks</p>`}
${more ? html`<p><a href="${ctx.href('tasks:list', {}, { status: c.status, q: q.q, list: q.list, assignee: q.assignee, tag: q.tag, priority: q.priority, folder: q.folder, sort: 'position' })}">and ${more} more, in Tasks</a></p>` : ''}
</section>`;
    })}</div>`)}`;
  }

  async function moveTo(ctx, el, id, to) {
    var r = await ctx.run(function (repo) { return V.move_task(repo, ctx.actor, id, to.status, to.before, ctx.shown('task', id)); });
    if (!r) return;
    if (r.undo) TV.completed(ctx, r); else ctx.done();
    TV.keepFocus(el, 'card-' + id);
  }

  // The card as the page shows it now: {c, i}, or null when it is no longer there.
  function find(columns, id) {
    for (var c = 0; c < columns.length; c++) {
      for (var i = 0; i < columns[c].shown.length; i++) if (columns[c].shown[i].id === id) return { c: c, i: i };
    }
    return null;
  }

  return {
    SHOWN: SHOWN,
    title: function () { return 'Board'; },
    render: render,
    mount: function (view) { return DRAG.mount(view); },
    actions: {
      toggle: TV.toggle,
      move: async function (ctx, el) {
        var id = el.getAttribute('data-id'), columns = columnsOf(ctx), at = find(columns, id);
        var to = at && step(columns, at.c, at.i, el.getAttribute('data-way'));
        if (to) await moveTo(ctx, el, id, to);
      },
      // what drag.js dropped; put back where it was, nothing is written
      drop: async function (ctx, el) {
        var id = el.getAttribute('data-id'), to = { status: el.getAttribute('data-to'), before: el.getAttribute('data-before') || null };
        var columns = columnsOf(ctx), at = find(columns, id);
        if (at && columns[at.c].status === to.status) {
          var next = columns[at.c].all[at.i + 1];
          if ((next ? next.id : null) === to.before) return;
        }
        await moveTo(ctx, el, id, to);
      }
    },
    forms: { quick: TV.addQuick }
  };
});
