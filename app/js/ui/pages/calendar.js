/*
 * The calendar: a month or a week of days from Monday, each with the tasks due on it. A task goes to another day by
 * dragging it, or a day at a time with its two arrows. The month or the week and the filters are in the address.
 */
// @relation(CAL-0001, scope=file)
// @relation(CAL-0002, scope=file)
// @relation(CAL-0003, scope=file)
// @relation(CAL-0004, scope=file)
// @relation(UI-0005, scope=file)
// @relation(UI-0036, scope=file)
// @relation(SEC-0004, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../html.js') : root.TABS.html, node ? require('../detail-panel.js') : root.TABS.detailPanel,
    node ? require('../drag.js') : root.TABS.drag, node ? require('./task-views.js') : root.TABS.taskViews,
    node ? require('../router.js') : root.TABS.router, node ? require('../../util.js') : root.TABS.util,
    node ? require('../../domain/days.js') : root.TABS.days, node ? require('../../domain/tasks/calendar.js') : root.TABS.taskCalendar,
    node ? require('../../domain/tasks/status.js') : root.TABS.taskStatus, node ? require('../../services/tasks.js') : root.TABS.services.tasks);
  if (node) module.exports = api;
  else ((root.TABS = root.TABS || {}).pages = root.TABS.pages || {}).calendar = api;
})(typeof self !== 'undefined' ? self : globalThis, function (H, DP, DRAG, TV, R, U, D, C, S, V) {
  'use strict';

  var html = H.html, attr = H.attr;
  var IN_MONTH = 4, IN_WEEK = 100; // tasks shown in a day
  var FIRST = D.number('0001-01-01'), LAST = D.number('9999-12-31');
  var NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  // The day `n` days after `date`, or null outside the years a file can hold.
  function other(date, n) {
    var x = D.number(date) + n;
    return x < FIRST || x > LAST ? null : D.iso(x);
  }

  // What the address asks for: {week: day} or {month: 'YYYY-MM'}; what is not one is the month of today.
  // @relation(CAL-0004, scope=function)
  function asked(ctx) {
    var week = R.get(ctx.route.query, 'week'), month = R.get(ctx.route.query, 'month');
    if (U.isDate(week)) return { week: week, month: null };
    return { week: null, month: U.isDate(month + '-01') ? month : S.today(ctx.model, ctx.now).slice(0, 7) };
  }

  function weeksOf(ctx) {
    var at = asked(ctx), tasks = TV.picked(ctx, TV.queryOf(ctx.route));
    return at.week ? [C.week(ctx.model, at.week, tasks, ctx.now)] : C.month(ctx.model, at.month, tasks, ctx.now);
  }

  function dayShort(date) { return Number(date.slice(8)) + ' ' + TV.MONTHS[D.month(date) - 1] + ' ' + D.year(date); }

  function heading(at, days) {
    if (!at.week) return NAMES[+at.month.slice(5) - 1] + ' ' + +at.month.slice(0, 4);
    var first = firstDay(days);
    return 'Week ' + C.weekNumber(first) + ', from ' + dayShort(first);
  }

  // The first day of a week that a file can hold.
  function firstDay(week) { return week.filter(function (d) { return d.date; })[0].date; }

  // A week of the month, with its number first. One with nothing in it is left out on a phone (tasks.css).
  // @relation(CAL-0005, scope=function)
  function monthRow(ctx, week) {
    var n = C.weekNumber(firstDay(week)), bare = week.every(function (d) { return !d.tasks.length && !d.today; });
    return html`<tr${attr('class', bare && 'bare')}><th scope="row" class="week-number" aria-label="Week ${n}"><span class="week-word" aria-hidden="true">Week </span>${n}</th>${week.map(function (d) { return dayCell(ctx, d, IN_MONTH, false); })}</tr>`;
  }

  function chip(ctx, t) {
    var state = S.dueState(ctx.model, t, ctx.now), edit = ctx.canEdit(t);
    var arrow = function (way, n, sign) {
      var to = other(t.due, n);
      return html`<button type="button" id="${way}-${t.id}" data-action="shift" data-days="${n}" data-id="${t.id}"${attr('disabled', !to)} aria-label="Move ${t.title}${to ? ' to ' + TV.plainDay(to) : ''}">${sign}</button>`;
    };
    return html`<li class="chip${t.status === 'done' ? ' is-done' : state === 'overdue' ? ' is-late' : ''}"${attr('data-drag', edit && t.id)}${attr('draggable', edit && 'true')}>${TV.dot(ctx.model, t.list)}<a data-detail draggable="false" id="chip-${t.id}" href="${ctx.href('tasks:detail', { id: t.id })}" title="${t.title}">${t.due_time ? t.due_time + ' ' : ''}${t.title || '(no title)'}</a>${TV.folderBadge(ctx.model, 'task', t.id)}${t.repeat ? html`<span class="muted" title="${TV.repeatText(t.repeat, S.today(ctx.model, ctx.now))}">↻</span>` : ''}${edit ? html`<span class="chip-moves">${arrow('earlier', -1, '‹')}${arrow('later', 1, '›')}</span>` : ''}</li>`;
  }

  function dayCell(ctx, d, most, inWeek) {
    if (!d.date) return html`<td class="day outside"></td>`;
    var more = d.tasks.length - most, n = Number(d.date.slice(8)), name = TV.plainDay(d.date);
    return html`<td class="day${d.inMonth ? '' : ' outside'}${d.today ? ' is-today' : ''}${d.tasks.length ? '' : ' empty'}" data-drop="${d.date}"${attr('aria-current', d.today && 'date')}>
<div class="day-head"><span class="day-name" aria-hidden="true">${TV.DAYS[D.weekday(d.date)]}</span> ${ctx.can.edit ? html`<a href="${ctx.href('tasks:create', {}, { due: d.date })}" aria-label="${name}: new task" title="New task on this day">${n}</a>` : html`<span aria-label="${name}">${n}</span>`}</div>
${d.tasks.length ? html`<ul class="chips">${d.tasks.slice(0, most).map(function (t) { return chip(ctx, t); })}</ul>` : ''}
${more > 0 ? (inWeek ? html`<a class="more" href="${ctx.href('tasks:list', {}, { sort: 'due' })}">and ${more} more, in Tasks</a>` : html`<a class="more" href="${ctx.withQuery({ month: null, week: d.date })}">and ${more} more</a>`) : ''}</td>`;
  }

  function render(ctx) {
    var q = TV.queryOf(ctx.route), at = asked(ctx), weeks = weeksOf(ctx), today = S.today(ctx.model, ctx.now);
    var before = at.week ? other(at.week, -7) : C.shift(at.month, -1), after = at.week ? other(at.week, 7) : C.shift(at.month, 1);
    var link = function (to, text, label) {
      if (!to || to === at.month) return '';
      return html`<a class="button" href="${ctx.withQuery(at.week ? { week: to } : { month: to })}" aria-label="${label}">${text}</a>`;
    };
    // from a month to one of its weeks: today's when it is in the month, else the first
    var week = at.week || (today.slice(0, 7) === at.month ? today : at.month + '-01');
    return html`<div class="page-head"><h1 id="calendar-title" tabindex="-1">${heading(at, weeks[0])}</h1><div class="actions-row">${DP.switchHtml()}</div></div>
${TV.quickAdd(ctx)}
<div class="actions-row calendar-nav">${link(before, '‹', at.week ? 'The week before' : 'The month before')}
  <a class="button" href="${ctx.withQuery(at.week ? { week: today } : { month: null })}">Today</a>
  ${link(after, '›', at.week ? 'The week after' : 'The month after')}
  <span class="calendar-span"><a class="button" href="${ctx.withQuery({ week: null, month: at.month || at.week.slice(0, 7) })}"${attr('aria-current', !at.week && 'true')}>Month</a>
  <a class="button" href="${ctx.withQuery({ month: null, week: week })}"${attr('aria-current', !!at.week && 'true')}>Week</a></span></div>
<form class="filters" data-form="table-filter" role="search">
  ${TV.picks(ctx, q)}
  <button type="submit">Filter</button>
  <a href="${ctx.href('calendar', {}, at.week ? { week: at.week } : { month: at.month })}">Clear</a>
</form>
${ctx.can.edit ? html`<button type="button" id="drop-move" data-action="drop" hidden></button>` : ''}
${DP.layout(html`<table class="calendar${at.week ? ' one-week' : ''}">
<thead><tr>${at.week ? '' : html`<th scope="col" class="week-number"><abbr title="Week">Wk</abbr></th>`}${TV.DAYS.map(function (d) { return html`<th scope="col">${d}</th>`; })}</tr></thead>
<tbody>${weeks.map(function (w) { return at.week ? html`<tr>${w.map(function (d) { return dayCell(ctx, d, IN_WEEK, true); })}</tr>` : monthRow(ctx, w); })}</tbody>
</table>`)}`;
  }

  // A task put on another day. The view shows it, so only what it does not show is said: a start that moved too, or a
  // task that is no longer in the days shown.
  // @relation(CAL-0003, scope=function)
  async function moveTo(ctx, el, id, day) {
    var was = ctx.model.task.get(id);
    if (!day || (was && was.due === day)) return;
    var t = await ctx.run(function (repo) { return V.move_to_day(repo, ctx.actor, id, day, ctx.shown('task', id)); });
    if (!t) return;
    var seen = weeksOf(ctx).some(function (w) { return w.some(function (d) { return d.date === day; }); });
    var said = was && was.start !== t.start ? 'Its start moved to the same day.' : '';
    ctx.done(seen && !said ? null : "Moved '" + t.title + "' to " + TV.plainDay(day) + '.' + (said ? ' ' + said : ''));
    TV.keepFocus(el, 'chip-' + id, 'calendar-title');
  }

  return {
    IN_MONTH: IN_MONTH, IN_WEEK: IN_WEEK,
    title: function (ctx) { return heading(asked(ctx), weeksOf(ctx)[0]); },
    render: render,
    mount: function (view) { return DRAG.mount(view); },
    actions: {
      toggle: TV.toggle,
      shift: function (ctx, el) {
        var id = el.getAttribute('data-id'), t = ctx.model.task.get(id);
        return t && t.due ? moveTo(ctx, el, id, other(t.due, +el.getAttribute('data-days'))) : undefined;
      },
      drop: function (ctx, el) { return moveTo(ctx, el, el.getAttribute('data-id'), el.getAttribute('data-to')); }
    },
    forms: { quick: TV.addQuick }
  };
});
